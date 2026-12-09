/// <reference path="../pb_data/types.d.ts" />
//
// Routines: one tracker_activities record now covers several weekdays and
// seasons, with minute precision.
//
//   season (select)      -> seasons (multi-select)
//   dayOfWeek (number)   -> days    (multi-select: sun, mon, ..., sat)
//   startHour / endHour  -> startMinute / endMinute (minutes since 00:00, end <= 1440)
//
// Existing rows that only differ in season/day are merged into as few records
// as possible without changing what the tracker shows: rows are grouped by
// content and time, then seasons that share the exact same set of days become
// one record. Uploaded photos are compared by content, not file name (each row
// holds its own copy, saved under a unique name), so rows only merge when their
// photos are the same images; the merged record keeps its own files.
//
// tracker_events gains an "allDay" flag, used by the admin UI. All-day events
// are stored as start 00:00 → end 00:00 of the day after the last day.

const SEASONS = ["spring", "summer", "autumn", "winter"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

migrate(
  (app) => {
    let collection;
    try {
      collection = app.findCollectionByNameOrId("tracker_activities");
    } catch (_) {
      return; // PB_SKIP_BOOTSTRAP: nothing to convert
    }

    const fsys = app.newFilesystem();
    // Same image => same fingerprint. Falls back to the unique file name, which
    // keeps the row on its own, if the file cannot be read.
    const photoFingerprint = (record, name) => {
      try {
        const reader = fsys.getReader(record.baseFilesPath() + "/" + name);
        try {
          return $security.sha256(toString(reader));
        } finally {
          reader.close();
        }
      } catch (_) {
        return "name:" + name;
      }
    };

    let old;
    try {
      old = app.findAllRecords(collection).map((record) => ({
        record,
        season: record.getString("season"),
        day: record.getInt("dayOfWeek"),
        start: record.getInt("startHour") * 60,
        end: Math.min(1440, record.getInt("endHour") * 60),
        key: JSON.stringify([
          record.getString("title"),
          record.getString("notes"),
          record.getString("images"),
          record.getString("imageOrder"),
          record.getStringSlice("photos").map((name) => photoFingerprint(record, name)),
          record.getInt("startHour"),
          record.getInt("endHour"),
        ]),
      }));
    } finally {
      fsys.close();
    }

    collection.fields.add(
      new Field({ type: "select", name: "seasons", maxSelect: 4, values: SEASONS }),
    );
    collection.fields.add(
      new Field({ type: "select", name: "days", maxSelect: 7, values: DAYS }),
    );
    collection.fields.add(
      new Field({ type: "number", name: "startMinute", min: 0, max: 1439, onlyInt: true }),
    );
    collection.fields.add(
      new Field({ type: "number", name: "endMinute", min: 1, max: 1440, onlyInt: true }),
    );
    app.save(collection);

    // key -> season -> { days:Set, rows:[] }
    const groups = new Map();
    for (const row of old) {
      if (!groups.has(row.key)) groups.set(row.key, new Map());
      const bySeason = groups.get(row.key);
      if (!bySeason.has(row.season)) bySeason.set(row.season, { days: new Set(), rows: [] });
      const entry = bySeason.get(row.season);
      entry.days.add(row.day);
      entry.rows.push(row);
    }

    let kept = 0;
    for (const bySeason of groups.values()) {
      // seasons with identical day sets become one record
      const byDaySet = new Map();
      for (const [season, entry] of bySeason) {
        const daySet = Array.from(entry.days).sort().join(",");
        if (!byDaySet.has(daySet)) byDaySet.set(daySet, { seasons: [], rows: [] });
        const merged = byDaySet.get(daySet);
        merged.seasons.push(season);
        merged.rows.push(...entry.rows);
      }

      for (const [daySet, merged] of byDaySet) {
        const [primary, ...duplicates] = merged.rows;
        const record = primary.record;
        record.set(
          "seasons",
          SEASONS.filter((season) => merged.seasons.includes(season)),
        );
        record.set(
          "days",
          daySet.split(",").map((day) => DAYS[Number(day)]),
        );
        record.set("startMinute", primary.start);
        record.set("endMinute", primary.end);
        app.save(record);
        for (const duplicate of duplicates) app.delete(duplicate.record);
        kept += 1;
      }
    }

    collection = app.findCollectionByNameOrId("tracker_activities");
    for (const name of ["season", "dayOfWeek", "startHour", "endHour"]) {
      collection.fields.removeByName(name);
    }
    collection.fields.getByName("seasons").required = true;
    collection.fields.getByName("days").required = true;
    collection.fields.getByName("endMinute").required = true;
    app.save(collection);

    const events = app.findCollectionByNameOrId("tracker_events");
    events.fields.add(new Field({ type: "bool", name: "allDay" }));
    app.save(events);

    console.log(`[routines] merged ${old.length} activity rows into ${kept} routines`);
  },
  (app) => {
    let collection;
    try {
      collection = app.findCollectionByNameOrId("tracker_activities");
    } catch (_) {
      return;
    }

    const routines = app.findAllRecords(collection).map((record) => ({
      record,
      seasons: record.getStringSlice("seasons"),
      days: record.getStringSlice("days").map((day) => DAYS.indexOf(day)),
      startHour: Math.floor(record.getInt("startMinute") / 60),
      endHour: Math.max(1, Math.ceil(record.getInt("endMinute") / 60)),
    }));

    collection.fields.add(
      new Field({ type: "select", name: "season", maxSelect: 1, values: SEASONS }),
    );
    collection.fields.add(new Field({ type: "number", name: "dayOfWeek", min: 0, max: 6, onlyInt: true }));
    collection.fields.add(new Field({ type: "number", name: "startHour", min: 0, max: 23, onlyInt: true }));
    collection.fields.add(new Field({ type: "number", name: "endHour", min: 1, max: 24, onlyInt: true }));
    for (const name of ["seasons", "days", "endMinute"]) {
      collection.fields.getByName(name).required = false;
    }
    app.save(collection);

    for (const routine of routines) {
      let first = true;
      for (const season of routine.seasons) {
        for (const day of routine.days) {
          // the original record (and its uploaded photos) keeps the first slot
          const record = first ? routine.record : new Record(collection);
          if (!first) {
            for (const name of ["title", "notes", "images", "imageOrder"]) {
              record.set(name, routine.record.getString(name));
            }
          }
          record.set("season", season);
          record.set("dayOfWeek", day);
          record.set("startHour", routine.startHour);
          record.set("endHour", routine.endHour);
          app.save(record);
          first = false;
        }
      }
    }

    collection = app.findCollectionByNameOrId("tracker_activities");
    for (const name of ["seasons", "days", "startMinute", "endMinute"]) {
      collection.fields.removeByName(name);
    }
    collection.fields.getByName("season").required = true;
    collection.fields.getByName("endHour").required = true;
    app.save(collection);

    const events = app.findCollectionByNameOrId("tracker_events");
    events.fields.removeByName("allDay");
    app.save(events);
  },
);
