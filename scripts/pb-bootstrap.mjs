import PocketBase from "pocketbase";

const pbUrl = process.env.PUBLIC_POCKETBASE_URL || "http://127.0.0.1:8090";
const superuserEmail = process.env.PB_SUPERUSER_EMAIL || "devadmin@example.com";
const superuserPassword = process.env.PB_SUPERUSER_PASSWORD || "devadmin123456";
const appName = process.env.PB_APP_NAME || "Parody homepage";
const appUrl = process.env.PB_APP_URL || "http://127.0.0.1:4321";
const senderName = process.env.PB_SENDER_NAME || "Parody homepage";
const senderAddress = process.env.PB_SENDER_ADDRESS || "no-reply@parody.local";
const smtpEnabled = String(process.env.PB_SMTP_ENABLED || "false") === "true";
const smtpHost = process.env.PB_SMTP_HOST || "";
const smtpPort = Number(process.env.PB_SMTP_PORT || 587);
const smtpUsername = process.env.PB_SMTP_USERNAME || "";
const smtpPassword = process.env.PB_SMTP_PASSWORD || "";
const smtpAuthMethod = process.env.PB_SMTP_AUTH_METHOD || "PLAIN";
const smtpTls = String(process.env.PB_SMTP_TLS || "false") === "true";
const googleOauthEnabled =
  String(process.env.PB_GOOGLE_OAUTH_ENABLED || "false") === "true";
const googleClientId = process.env.PB_GOOGLE_CLIENT_ID || "";
const googleClientSecret = process.env.PB_GOOGLE_CLIENT_SECRET || "";
const githubOauthEnabled =
  String(process.env.PB_GITHUB_OAUTH_ENABLED || "false") === "true";
const githubClientId = process.env.PB_GITHUB_CLIENT_ID || "";
const githubClientSecret = process.env.PB_GITHUB_CLIENT_SECRET || "";
const discordOauthEnabled =
  String(process.env.PB_DISCORD_OAUTH_ENABLED || "false") === "true";
const discordClientId = process.env.PB_DISCORD_CLIENT_ID || "";
const discordClientSecret = process.env.PB_DISCORD_CLIENT_SECRET || "";
const instagramOauthEnabled =
  String(process.env.PB_INSTAGRAM_OAUTH_ENABLED || "false") === "true";
const instagramClientId = process.env.PB_INSTAGRAM_CLIENT_ID || "";
const instagramClientSecret = process.env.PB_INSTAGRAM_CLIENT_SECRET || "";

const pb = new PocketBase(pbUrl);

function textField(name, required = false, options = {}) {
  return { type: "text", name, required, ...options };
}

function numberField(name, required = false, options = {}) {
  return { type: "number", name, required, ...options };
}

function dateField(name, required = false, options = {}) {
  return { type: "date", name, required, ...options };
}

function fileField(name, required = false, options = {}) {
  return { type: "file", name, required, ...options };
}

function selectField(name, values, required = false, options = {}) {
  return { type: "select", name, required, values, ...options };
}

function trackerImageFields() {
  return [
    textField("images", false, { max: 4000 }),
    textField("imageOrder", false, { max: 6000 }),
    fileField("photos", false, {
      maxSelect: 12,
      maxSize: 5242880,
      mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    }),
  ];
}

const exampleTrackerActivities = [
  {
    season: "spring",
    dayOfWeek: 1,
    startHour: 8,
    endHour: 11,
    title: "Coffee analytics and dramatic life planning",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes:
      "The morning starts with spreadsheets, calendar triage, and one optimistic playlist.",
  },
  {
    season: "summer",
    dayOfWeek: 5,
    startHour: 18,
    endHour: 22,
    title: "Long evening walk and weather commentary",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes: "Usually becomes a full diplomatic summit about ice cream choices.",
  },
  {
    season: "autumn",
    dayOfWeek: 3,
    startHour: 19,
    endHour: 22,
    title: "Board games and tactical snacks",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes:
      "Expect rule clarifications, dramatic pauses, and a lot of diplomacy.",
  },
  {
    season: "winter",
    dayOfWeek: 6,
    startHour: 10,
    endHour: 13,
    title: "Blanket armor and slow coding",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes: "Tea is mandatory. Ambition is negotiable.",
  },
];

const exampleTrackerEvents = [
  {
    date: "2026-04-12",
    startAt: "2026-04-12T09:00",
    endAt: "2026-04-12T23:00",
    title: "Website launch day",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes:
      "The schedule is suspended while the birthday site is celebrated in public.",
  },
  {
    date: "2026-04-18",
    startAt: "2026-04-18T10:00",
    endAt: "2026-04-18T23:00",
    title: "Birthday main character day",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes:
      "All normal tasks are replaced with cake logistics and selective availability.",
  },
  {
    date: "2026-04-19",
    startAt: "2026-04-19T12:00",
    endAt: "2026-04-19T14:00",
    title: "Lunch with friends",
    images: ["/assets/about-me/bdmendes-2022.jpg"],
    notes:
      "A timed event for food, conversation, and unnecessary dessert analysis.",
  },
];

const exampleGuestbookMessages = [
  {
    posterDisplayName: "oldfriend@example.com",
    authorName: "Old Friend",
    authorEmail: "oldfriend@example.com",
    text: "Happy birthday legend. Your snack optimization algorithm changed lives.",
    status: "approved",
    createdAt: "2026-04-10T12:00:00.000Z",
  },
  {
    posterDisplayName: "trustedcousin@example.com",
    authorName: "Trusted Cousin",
    authorEmail: "trustedcousin@example.com",
    text: "I can confirm the timetable is accurate and the coffee output is elite.",
    status: "approved",
    createdAt: "2026-04-11T09:30:00.000Z",
  },
  {
    posterDisplayName: "guest@example.com",
    authorName: "Guest Awaiting Review",
    authorEmail: "guest@example.com",
    text: "Leaving a message that should appear after moderation.",
    status: "pending",
    createdAt: "2026-04-12T08:00:00.000Z",
  },
];

async function getCollectionByName(name) {
  try {
    return await pb.collections.getFirstListItem(`name=\"${name}\"`);
  } catch {
    return null;
  }
}

async function upsertCollection(definition) {
  const existing = await getCollectionByName(definition.name);
  if (existing) {
    await pb.collections.update(existing.id, definition);
    console.log(`Updated collection: ${definition.name}`);
    return;
  }

  await pb.collections.create(definition);
  console.log(`Created collection: ${definition.name}`);
}

function getOauthProviders(existingProviders = []) {
  const filtered = existingProviders.filter(
    (item) =>
      !["google", "github", "discord", "instagram"].includes(item?.name),
  );
  const configured = [];

  if (googleOauthEnabled && googleClientId && googleClientSecret) {
    configured.push({
      name: "google",
      clientId: googleClientId,
      clientSecret: googleClientSecret,
    });
  }

  if (githubOauthEnabled && githubClientId && githubClientSecret) {
    configured.push({
      name: "github",
      clientId: githubClientId,
      clientSecret: githubClientSecret,
    });
  }

  if (discordOauthEnabled && discordClientId && discordClientSecret) {
    configured.push({
      name: "discord",
      clientId: discordClientId,
      clientSecret: discordClientSecret,
    });
  }

  if (instagramOauthEnabled && instagramClientId && instagramClientSecret) {
    configured.push({
      name: "instagram",
      clientId: instagramClientId,
      clientSecret: instagramClientSecret,
    });
  }

  return [...filtered, ...configured];
}

async function updateAppSettings() {
  const current = await pb.settings.getAll();
  const updated = {
    ...current,
    meta: {
      ...current.meta,
      appName,
      appURL: appUrl,
      senderName,
      senderAddress,
    },
    smtp: {
      ...current.smtp,
      enabled: smtpEnabled,
      host: smtpHost,
      port: smtpPort,
      username: smtpUsername,
      password: smtpPassword,
      authMethod: smtpAuthMethod,
      tls: smtpTls,
    },
  };

  await pb.settings.update(updated);
  console.log("Updated PocketBase app settings (meta/smtp).");
}

function toFormDataPayload(record) {
  const formData = new FormData();

  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      formData.set(
        key,
        value
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
          .join("\n"),
      );
      continue;
    }

    formData.set(key, String(value));
  }

  return formData;
}

async function upsertRecord(collectionName, filter, record) {
  const payload = toFormDataPayload(record);

  try {
    const existing = await pb
      .collection(collectionName)
      .getFirstListItem(filter);
    await pb.collection(collectionName).update(existing.id, payload);
    console.log(`Updated seed record in ${collectionName}: ${filter}`);
  } catch {
    try {
      await pb.collection(collectionName).create(payload);
      console.log(`Created seed record in ${collectionName}: ${filter}`);
    } catch (createError) {
      const details =
        createError && typeof createError === "object"
          ? JSON.stringify(createError, null, 2)
          : String(createError);
      console.error(
        `Failed creating seed record in ${collectionName} for filter: ${filter}`,
      );
      console.error(`Record payload: ${JSON.stringify(record, null, 2)}`);
      console.error(`Create error details: ${details}`);
      throw createError;
    }
  }
}

async function seedData(
  activities = exampleTrackerActivities,
  events = exampleTrackerEvents,
  messages = exampleGuestbookMessages,
) {
  for (const slot of activities) {
    const slotRecord = {
      ...slot,
      dayOfWeek: String(slot.dayOfWeek),
      startHour: String(slot.startHour),
      endHour: String(slot.endHour),
    };

    await upsertRecord(
      "tracker_activities",
      `season = \"${slot.season}\" && dayOfWeek = ${slot.dayOfWeek} && startHour = ${slot.startHour} && endHour = ${slot.endHour} && title = \"${slot.title.replaceAll('"', '\\"')}\"`,
      slotRecord,
    );
  }

  for (const event of events) {
    const timeFilter = event.startAt ? ` && startAt = "${event.startAt}"` : "";

    await upsertRecord(
      "tracker_events",
      `date = \"${event.date}\"${timeFilter} && title = \"${event.title.replaceAll('"', '\\"')}\"`,
      event,
    );
  }
  for (const message of messages) {
    await upsertRecord(
      "guestbook_messages",
      `createdAt = \"${message.createdAt}\" && authorName = \"${message.authorName.replaceAll('"', '\\"')}\"`,
      message,
    );
  }

  console.log("Seeded example PocketBase data.");
}

function sameStringArray(a = [], b = []) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function normalizeSlot(slot) {
  return {
    ...slot,
    endHour: slot.endHour === 0 ? 24 : slot.endHour,
    images: Array.isArray(slot.images) ? slot.images : [],
  };
}

function generateActivitiesFromProfiles({
  templates,
  seasonDayProfiles,
  overrides = [],
}) {
  const generated = [];

  for (const [season, dayProfiles] of Object.entries(seasonDayProfiles)) {
    for (const [dayKey, profileName] of Object.entries(dayProfiles)) {
      const dayOfWeek = Number(dayKey);
      const blocks = templates[profileName] || [];

      for (const block of blocks) {
        generated.push(
          normalizeSlot({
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
    }
  }

  const byDay = new Map();
  for (const slot of generated) {
    const key = `${slot.season}:${slot.dayOfWeek}`;
    const slots = byDay.get(key) || [];
    slots.push(slot);
    byDay.set(key, slots);
  }

  // Overrides replace any intersecting base ranges for the same season/day.
  for (const rawOverride of overrides) {
    const override = normalizeSlot(rawOverride);
    if (override.endHour <= override.startHour) continue;

    const key = `${override.season}:${override.dayOfWeek}`;
    const daySlots = byDay.get(key) || [];
    const nextDaySlots = [];

    for (const slot of daySlots) {
      const hasOverlap =
        slot.startHour < override.endHour && override.startHour < slot.endHour;

      if (!hasOverlap) {
        nextDaySlots.push(slot);
        continue;
      }

      if (slot.startHour < override.startHour) {
        nextDaySlots.push({
          ...slot,
          endHour: override.startHour,
        });
      }

      if (override.endHour < slot.endHour) {
        nextDaySlots.push({
          ...slot,
          startHour: override.endHour,
        });
      }
    }

    nextDaySlots.push(override);
    byDay.set(key, nextDaySlots);
  }

  const result = [];

  for (const slots of byDay.values()) {
    slots.sort((a, b) => a.startHour - b.startHour);

    for (let i = 1; i < slots.length; i += 1) {
      const previous = slots[i - 1];
      const current = slots[i];
      if (current.startHour < previous.endHour) {
        throw new Error(
          `Overlapping slots for ${current.season} day ${current.dayOfWeek}: ${previous.title} and ${current.title}`,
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
        sameStringArray(last.images || [], slot.images || [])
      ) {
        last.endHour = slot.endHour;
      } else {
        merged.push({ ...slot });
      }
    }

    result.push(...merged);
  }

  return result;
}

async function main() {
  console.log(`Connecting to PocketBase at ${pbUrl}`);
  await pb
    .collection("_superusers")
    .authWithPassword(superuserEmail, superuserPassword);

  await updateAppSettings();

  const existingUsers = await getCollectionByName("users");
  const usersOauthProviders = getOauthProviders(
    existingUsers?.oauth2?.providers,
  );
  const usersOauthEnabled = usersOauthProviders.length > 0;

  await upsertCollection({
    name: "users",
    type: "auth",
    listRule: "@request.auth.collectionName = '_superusers'",
    viewRule:
      "id = @request.auth.id || @request.auth.collectionName = '_superusers'",
    createRule: "",
    updateRule:
      "id = @request.auth.id || @request.auth.collectionName = '_superusers'",
    deleteRule: "@request.auth.collectionName = '_superusers'",
    fields: [
      selectField("role", ["user", "trusted", "admin"], false, {
        maxSelect: 1,
      }),
      textField("displayName", false, { max: 120 }),
    ],
    oauth2: {
      enabled: usersOauthEnabled,
      providers: usersOauthProviders,
      mappedFields: {
        id: "",
        name: "name",
        username: "email",
        avatarURL: "picture",
      },
    },
  });

  await upsertCollection({
    name: "tracker_activities",
    type: "base",
    listRule: "",
    viewRule: "",
    createRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    updateRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    deleteRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    fields: [
      selectField("season", ["spring", "summer", "autumn", "winter"], true, {
        maxSelect: 1,
      }),
      numberField("dayOfWeek", false, { min: 0, max: 6, onlyInt: true }),
      numberField("startHour", false, { min: 0, max: 23, onlyInt: true }),
      numberField("endHour", true, { min: 1, max: 24, onlyInt: true }),
      textField("title", true, { max: 180 }),
      ...trackerImageFields(),
      textField("notes", false, { max: 1000 }),
    ],
  });

  await upsertCollection({
    name: "tracker_events",
    type: "base",
    listRule: "",
    viewRule: "",
    createRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    updateRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    deleteRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    fields: [
      dateField("date", true),
      textField("startAt", false, { max: 30 }),
      textField("endAt", false, { max: 30 }),
      textField("title", true, { max: 180 }),
      ...trackerImageFields(),
      textField("notes", false, { max: 1000 }),
    ],
  });

  await upsertCollection({
    name: "guestbook_messages",
    type: "base",
    listRule:
      "status = 'approved' || authorEmail = @request.auth.email || @request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    viewRule:
      "status = 'approved' || authorEmail = @request.auth.email || @request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    createRule: "@request.auth.id != ''",
    updateRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    deleteRule:
      "@request.auth.collectionName = '_superusers' || @request.auth.role = 'admin'",
    fields: [
      textField("posterDisplayName", false, { max: 120 }),
      textField("authorName", true, { max: 80 }),
      textField("authorEmail", false, { max: 255 }),
      textField("text", true, { max: 500 }),
      selectField("status", ["pending", "approved", "rejected"], true, {
        maxSelect: 1,
      }),
      dateField("createdAt", true),
    ],
  });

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

  const generatedActivities = generateActivitiesFromProfiles({
    templates,
    seasonDayProfiles,
    overrides,
  });

  await seedData(generatedActivities, [], []);

  console.log("PocketBase bootstrap complete.");
}

main().catch((error) => {
  const details =
    error && typeof error === "object"
      ? JSON.stringify(error, null, 2)
      : String(error);
  console.error("Bootstrap failed:", error?.message || error);
  console.error("Bootstrap error details:", details);
  process.exit(1);
});
