/// <reference path="../pb_data/types.d.ts" />
//
// First-run setup: settings, superuser, collections and the seeded weekly
// schedule. Runs once per database (PocketBase records it in _migrations).
// It does nothing on a database that already has the app's collections
// (e.g. restored production data, or an existing dev database).
//
// Configuration comes from the same environment variables as before:
// PB_SUPERUSER_*, PB_APP_*, PB_SENDER_*, PB_SMTP_*, PB_<PROVIDER>_*, PB_SKIP_BOOTSTRAP.

migrate((app) => {
  const env = (name, fallback) => {
    const value = $os.getenv(name);
    return value === "" ? fallback : value;
  };
  const flag = (name) => env(name, "false") === "true";

  try {
    app.findCollectionByNameOrId("tracker_activities");
    console.log("[bootstrap] collections already exist, skipping");
    return;
  } catch (_) {
    // fresh database: continue
  }

  // --- superuser -----------------------------------------------------------
  const suEmail = env("PB_SUPERUSER_EMAIL", "admin@example.com");
  const suPassword = env("PB_SUPERUSER_PASSWORD", "changeme123");
  let superuser;
  try {
    superuser = app.findAuthRecordByEmail("_superusers", suEmail);
  } catch (_) {
    superuser = new Record(app.findCollectionByNameOrId("_superusers"));
    superuser.set("email", suEmail);
  }
  superuser.set("password", suPassword);
  app.save(superuser);

  if (flag("PB_SKIP_BOOTSTRAP")) {
    console.log("[bootstrap] PB_SKIP_BOOTSTRAP=true: only the superuser was created");
    return;
  }

  // --- app settings ----------------------------------------------------------
  const settings = app.settings();
  settings.meta.appName = env("PB_APP_NAME", "Parody homepage");
  settings.meta.appURL = env("PB_APP_URL", "http://127.0.0.1:4321");
  settings.meta.senderName = env("PB_SENDER_NAME", "Parody homepage");
  settings.meta.senderAddress = env("PB_SENDER_ADDRESS", "no-reply@parody.local");
  settings.smtp.enabled = flag("PB_SMTP_ENABLED");
  settings.smtp.host = env("PB_SMTP_HOST", "");
  settings.smtp.port = parseInt(env("PB_SMTP_PORT", "587"), 10);
  settings.smtp.username = env("PB_SMTP_USERNAME", "");
  settings.smtp.password = env("PB_SMTP_PASSWORD", "");
  settings.smtp.authMethod = env("PB_SMTP_AUTH_METHOD", "PLAIN");
  settings.smtp.tls = flag("PB_SMTP_TLS");
  app.save(settings);

  // --- users -----------------------------------------------------------------
  const providers = [];
  for (const name of ["google", "github", "discord"]) {
    const key = name.toUpperCase();
    const clientId = env(`PB_${key}_CLIENT_ID`, "");
    const clientSecret = env(`PB_${key}_CLIENT_SECRET`, "");
    if (flag(`PB_${key}_OAUTH_ENABLED`) && clientId && clientSecret) {
      providers.push({ name, clientId, clientSecret });
    }
  }

  const SUPERUSER = "@request.auth.collectionName = '_superusers'";
  const ADMIN = `${SUPERUSER} || @request.auth.role = 'admin'`;

  const users = app.findCollectionByNameOrId("users");
  unmarshal(
    {
      listRule: SUPERUSER,
      viewRule: `id = @request.auth.id || ${SUPERUSER}`,
      createRule: "",
      updateRule: `id = @request.auth.id || ${SUPERUSER}`,
      deleteRule: SUPERUSER,
      oauth2: {
        enabled: providers.length > 0,
        providers,
        mappedFields: { id: "", name: "", username: "email", avatarURL: "" },
      },
    },
    users,
  );
  // The app's users only have these custom fields.
  for (const name of ["name", "avatar", "created", "updated"]) {
    users.fields.removeByName(name);
  }
  users.fields.addAt(
    1,
    new Field({ type: "select", name: "role", maxSelect: 1, values: ["user", "trusted", "admin"] }),
  );
  users.fields.addAt(2, new Field({ type: "text", name: "displayName", max: 120 }));
  app.save(users);

  // --- app collections -------------------------------------------------------
  const trackerImageFields = () => [
    { type: "text", name: "images", max: 4000 },
    { type: "text", name: "imageOrder", max: 6000 },
    {
      type: "file",
      name: "photos",
      maxSelect: 12,
      maxSize: 5242880,
      mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    },
  ];

  app.save(
    new Collection({
      type: "base",
      name: "tracker_activities",
      listRule: "",
      viewRule: "",
      createRule: ADMIN,
      updateRule: ADMIN,
      deleteRule: ADMIN,
      fields: [
        { type: "select", name: "season", required: true, maxSelect: 1, values: ["spring", "summer", "autumn", "winter"] },
        { type: "number", name: "dayOfWeek", min: 0, max: 6, onlyInt: true },
        { type: "number", name: "startHour", min: 0, max: 23, onlyInt: true },
        { type: "number", name: "endHour", required: true, min: 1, max: 24, onlyInt: true },
        { type: "text", name: "title", required: true, max: 180 },
        ...trackerImageFields(),
        { type: "text", name: "notes", max: 1000 },
      ],
    }),
  );

  app.save(
    new Collection({
      type: "base",
      name: "tracker_events",
      listRule: "",
      viewRule: "",
      createRule: ADMIN,
      updateRule: ADMIN,
      deleteRule: ADMIN,
      fields: [
        { type: "date", name: "date", required: true },
        { type: "text", name: "startAt", max: 30 },
        { type: "text", name: "endAt", max: 30 },
        { type: "text", name: "title", required: true, max: 180 },
        ...trackerImageFields(),
        { type: "text", name: "notes", max: 1000 },
      ],
    }),
  );

  const GUESTBOOK_READ = `status = 'approved' || authorEmail = @request.auth.email || ${ADMIN}`;
  app.save(
    new Collection({
      type: "base",
      name: "guestbook_messages",
      listRule: GUESTBOOK_READ,
      viewRule: GUESTBOOK_READ,
      createRule: "@request.auth.id != ''",
      updateRule: ADMIN,
      deleteRule: ADMIN,
      fields: [
        { type: "text", name: "posterDisplayName", max: 120 },
        { type: "text", name: "authorName", required: true, max: 80 },
        { type: "text", name: "authorEmail", max: 255 },
        { type: "text", name: "text", required: true, max: 500 },
        { type: "select", name: "status", required: true, maxSelect: 1, values: ["pending", "approved", "rejected"] },
        { type: "date", name: "createdAt", required: true },
      ],
    }),
  );

  // --- seeded weekly schedule ------------------------------------------------
  const templates = {
    monday: [
      {
        startHour: 0,
        endHour: 8,
        title: "Sleeping and dreaming about being online",
      },
      {
        startHour: 8,
        endHour: 9,
        title: "Infinite baths // Washing over me at last",

        notes:
          "https://open.spotify.com/track/3lGs8BwNj35qaBx3uSOQdR?si=bedd4b0ad0cf4c12",
      },
      {
        startHour: 9,
        endHour: 12,
        title: "Morning routine and online presence calibration",
      },
      {
        startHour: 12,
        endHour: 13,
        title: "Lunch break",
      },
      {
        startHour: 13,
        endHour: 18,
        title: "Afternoon grind and PR review",

        notes:
          "This code is not functional enough. Requesting changes with no suggestions and a vague 'make it more online' comment.",
      },
      {
        startHour: 18,
        endHour: 21,
        title: "Beer o'clock with friends",

        notes: '"Manda vir aí umas asinhas"',
      },
      {
        startHour: 21,
        endHour: 23,
        title: "Tucking in",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Late night brainrot and sleep",
      },
    ],
    tuesday: [
      {
        startHour: 0,
        endHour: 8,
        title: "Dreaming with Scala CLI",
      },
      {
        startHour: 8,
        endHour: 13,
        title: "The Great Refactor",
        notes: "Deleting 500 lines of code to feel something.",
      },
      {
        startHour: 13,
        endHour: 18,
        title: "Architecture astronautics",
        notes:
          "Drawing boxes on a virtual whiteboard until the logic starts making sense.",
      },
      {
        startHour: 18,
        endHour: 19,
        title: 'Walking through "Palácio de Cristal" park',
        notes:
          "Trying to see the city view but getting distracted by the turkeys instead.",
      },
      {
        startHour: 19,
        endHour: 23,
        title: 'Dinner and episode of "Friends"',
        notes:
          "The one where I put hake in the air fryer and it actually turns out good.",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Reading and falling asleep",
      },
    ],
    wednesday: [
      {
        startHour: 0,
        endHour: 8,
        title: "Dreaming about check mating Magnus Carlsen in a chess game",
      },
      {
        startHour: 8,
        endHour: 9,
        title: "Breakfast and news scrolling",
      },
      {
        startHour: 9,
        endHour: 12,
        title:
          "Implementing a new feature and getting distracted by a random optimization idea",
      },
      {
        startHour: 12,
        endHour: 14,
        title: "Lunch and reflection",
      },
      {
        startHour: 14,
        endHour: 18,
        title: "Teaching at FEUP",
        notes:
          "Explaining the concepts with real-life analogies and funny drawings.",
      },
      {
        startHour: 18,
        endHour: 23,
        title: "Evening of self-care and hobbies",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Writing poetry and then sleeping",
      },
    ],
    thursday: [
      {
        startHour: 0,
        endHour: 8,
        title:
          "Enjoing the sweetness of the bedsheets and the warmth of the pillow",
      },
      {
        startHour: 8,
        endHour: 9,
        title: 'Enjoing "Metro do Porto"',
      },
      {
        startHour: 9,
        endHour: 13,
        title: "Meetings and tasks at work",
        notes: "Teamwork, collaboration, and a lot of Slack messages.",
      },
      {
        startHour: 13,
        endHour: 14,
        title: "Lunch and touching grass",
        notes:
          "Stepping outside to feel the sun and the breeze, even if it's just for a few minutes.",
      },
      {
        startHour: 14,
        endHour: 18,
        title: "The Great Refactor Part 2: The Beuty and the Beast",
        notes:
          "Continuing the refactor from Tuesday, but now with more confidence and less code.",
      },
      {
        startHour: 18,
        endHour: 20,
        title: "Cooking as an algorithm",
        notes:
          "Optimizing the kitchen workflow for maximum flavor and minimum dishes.",
      },
      {
        startHour: 20,
        endHour: 23,
        title: 'Chess championship at "Clube de Xadrez do Porto"',
        notes:
          "The oldest chess club in the Iberian Peninsula. And it has the privelege of hosting Bruno's weekly battles.",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Late night chess analysis and sleep",
        notes:
          "Still thinking about the move that gave me the win, and the one that could have got me checkmated. The eternal rollercoaster of emotions.",
      },
    ],
    friday: [
      {
        startHour: 0,
        endHour: 8,
        title: "Sleeping and dreaming about the perfect codebase",
      },
      {
        startHour: 8,
        endHour: 9,
        title:
          "Enjoying the smell of coffee and the sound of seagulls waking up",
      },
      {
        startHour: 9,
        endHour: 12,
        title: "Friday morning flow",
      },
      {
        startHour: 12,
        endHour: 13,
        title: "Weekly team lunch",
      },
      {
        startHour: 13,
        endHour: 17,
        title: "Last push before the weekend and code cleanup",
      },
      {
        startHour: 17,
        endHour: 23,
        title: "Early weekend ritual",
        notes:
          "Walk by the river, going out for drinks, or just chilling at home.",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Late night weekend planning and sleep",
      },
    ],
    saturday: [
      {
        startHour: 0,
        endHour: 10,
        title: "Sleeping in and recovering from the week",
      },
      {
        startHour: 10,
        endHour: 12,
        title: "Gym session and swetting out the stress",
      },
      {
        startHour: 12,
        endHour: 14,
        title: "Lunch and youtube rabbit hole",
        notes:
          "Starting with a Scala video, moving onto a chess game analysis, and ending up watching a guy covering songs while cooking.",
      },
      {
        startHour: 14,
        endHour: 18,
        title: "Side project obsession",
        notes:
          "Building the right tool for the job, even if the job is just a fun idea in my head.",
      },
      {
        startHour: 18,
        endHour: 22,
        title: "Hanging out with friends and family",
      },
      {
        startHour: 22,
        endHour: 24,
        title: "Movie night",
      },
    ],
    sunday: [
      {
        startHour: 0,
        endHour: 10,
        title: "Sleeping in and dreaming about the perfect chess engine",
      },
      {
        startHour: 10,
        endHour: 14,
        title: "Lunch with family",
      },
      {
        startHour: 14,
        endHour: 18,
        title: "Pre-Monday triage",
        notes: "Washing dishes, doing laundry, and tiding up ideas.",
      },
      {
        startHour: 18,
        endHour: 23,
        title: "Relaxing and enjoying the Sunday vibes",
      },
      {
        startHour: 23,
        endHour: 24,
        title: "Early night and sleep",
      },
    ],
  };

  const seasonDayProfiles = {
    spring: {
      0: "sunday",
      1: "monday",
      2: "tuesday",
      3: "wednesday",
      4: "thursday",
      5: "friday",
      6: "saturday",
    },
    summer: {
      0: "sunday",
      1: "monday",
      2: "tuesday",
      3: "wednesday",
      4: "thursday",
      5: "friday",
      6: "saturday",
    },
    autumn: {
      0: "sunday",
      1: "monday",
      2: "tuesday",
      3: "wednesday",
      4: "thursday",
      5: "friday",
      6: "saturday",
    },
    winter: {
      0: "sunday",
      1: "monday",
      2: "tuesday",
      3: "wednesday",
      4: "thursday",
      5: "friday",
      6: "saturday",
    },
  };

  const overrides = [
    // --- SUMMER: High Heat, Low Logic ---
    {
      season: "summer",
      dayOfWeek: 3, // Wednesday
      startHour: 12,
      endHour: 14,
      title: "Thermal throttling and cold brew",

      notes:
        "My laptop fan sounds like a jet engine. I am currently 40% human, 60% iced coffee.",
    },
    {
      season: "summer",
      dayOfWeek: 6, // Saturday
      startHour: 18,
      endHour: 21,
      title: "Sunset scouting at Jardim do Morro",

      notes:
        "Trying to find a spot to sit that doesn't involve being in someone else's TikTok.",
    },
    {
      season: "summer",
      dayOfWeek: 5, // Friday
      startHour: 19,
      endHour: 23,
      title: "Festa de São João simulations",

      notes:
        "Practicing the art of hitting strangers with plastic hammers. High-latency social interaction.",
    },

    // --- AUTUMN: Academic Melancholy & Strategy ---
    {
      season: "autumn",
      dayOfWeek: 4, // Thursday
      startHour: 20,
      endHour: 23,
      title: "Theorycrafting the Sicilian Defense",

      notes:
        "Staring at a chessboard until the wooden pieces start judging my life choices.",
    },

    // --- WINTER: Optimization & Cozy Infrastructure ---
    {
      season: "winter",
      dayOfWeek: 0, // Sunday
      startHour: 16,
      endHour: 19,
      title: "Recursive Francesinha Analysis",

      notes: "Rating the sauce's viscosity. A highly scientific Sunday ritual.",
    },
    {
      season: "winter",
      dayOfWeek: 6, // Saturday
      startHour: 10,
      endHour: 13,
      title: "Hardware triage and cable management",
      notes:
        "Untangling the web of wires behind the desk. It's like refactoring, but for the physical world.",
    },

    // --- SPRING: Re-calibration & Fresh Syntax ---
    {
      season: "spring",
      dayOfWeek: 3, // Wednesday
      startHour: 17,
      endHour: 19,
      title: "Palácio de Cristal Turkey Diplomacy",

      notes:
        "Negotiating safe passage through the park. The peacocks have accepted me as one of their own.",
    },
  ];
  const activities = generateActivities(templates, seasonDayProfiles, overrides);
  const collection = app.findCollectionByNameOrId("tracker_activities");
  for (const slot of activities) {
    const record = new Record(collection);
    record.set("season", slot.season);
    record.set("dayOfWeek", slot.dayOfWeek);
    record.set("startHour", slot.startHour);
    record.set("endHour", slot.endHour);
    record.set("title", slot.title);
    record.set("notes", slot.notes || "");
    record.set("images", (slot.images || []).join("\n"));
    app.save(record);
  }
  console.log(`[bootstrap] seeded ${activities.length} tracker activities`);
});

// Expands day templates per season, applies overrides (cutting overlapping
// base slots), then merges adjacent identical slots.
function generateActivities(templates, seasonDayProfiles, overrides) {
  const normalize = (slot) =>
    Object.assign({}, slot, {
      endHour: slot.endHour === 0 ? 24 : slot.endHour,
      images: Array.isArray(slot.images) ? slot.images : [],
    });
  const sameImages = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  const byDay = new Map();
  for (const season of Object.keys(seasonDayProfiles)) {
    const dayProfiles = seasonDayProfiles[season];
    for (const dayKey of Object.keys(dayProfiles)) {
      const dayOfWeek = Number(dayKey);
      const key = `${season}:${dayOfWeek}`;
      const slots = byDay.get(key) || [];
      for (const block of templates[dayProfiles[dayKey]] || []) {
        slots.push(
          normalize({
            season,
            dayOfWeek,
            startHour: block.startHour,
            endHour: block.endHour,
            title: block.title,
            notes: block.notes,
            images: block.images,
          }),
        );
      }
      byDay.set(key, slots);
    }
  }

  for (const raw of overrides) {
    const override = normalize(raw);
    if (override.endHour <= override.startHour) continue;
    const key = `${override.season}:${override.dayOfWeek}`;
    const next = [];
    for (const slot of byDay.get(key) || []) {
      const overlaps = slot.startHour < override.endHour && override.startHour < slot.endHour;
      if (!overlaps) {
        next.push(slot);
        continue;
      }
      if (slot.startHour < override.startHour) {
        next.push(Object.assign({}, slot, { endHour: override.startHour }));
      }
      if (override.endHour < slot.endHour) {
        next.push(Object.assign({}, slot, { startHour: override.endHour }));
      }
    }
    next.push(override);
    byDay.set(key, next);
  }

  const result = [];
  for (const slots of byDay.values()) {
    slots.sort((a, b) => a.startHour - b.startHour);
    for (let i = 1; i < slots.length; i += 1) {
      if (slots[i].startHour < slots[i - 1].endHour) {
        throw new Error(
          `Overlapping slots for ${slots[i].season} day ${slots[i].dayOfWeek}: ${slots[i - 1].title} and ${slots[i].title}`,
        );
      }
    }
    const merged = [];
    for (const slot of slots) {
      const last = merged[merged.length - 1];
      if (
        last &&
        last.endHour === slot.startHour &&
        last.title === slot.title &&
        (last.notes || "") === (slot.notes || "") &&
        sameImages(last.images, slot.images)
      ) {
        last.endHour = slot.endHour;
      } else {
        merged.push(Object.assign({}, slot));
      }
    }
    result.push(...merged);
  }
  return result;
}
