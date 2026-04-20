import PocketBase from "pocketbase";

const pbUrl =
  process.env.PB_URL ||
  process.env.PUBLIC_POCKETBASE_URL ||
  "http://127.0.0.1:8090";
const superuserEmail = process.env.PB_SUPERUSER_EMAIL || "devadmin@example.com";
const superuserPassword = process.env.PB_SUPERUSER_PASSWORD || "devadmin123456";
const appName = process.env.PB_APP_NAME || "Birthday Control Center";
const appUrl = process.env.PB_APP_URL || "http://127.0.0.1:4321";
const senderName = process.env.PB_SENDER_NAME || "Birthday Ops";
const senderAddress =
  process.env.PB_SENDER_ADDRESS || "no-reply@birthday.local";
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
    images: [
      "https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80",
    ],
    notes:
      "The morning starts with spreadsheets, calendar triage, and one optimistic playlist.",
  },
  {
    season: "summer",
    dayOfWeek: 5,
    startHour: 18,
    endHour: 22,
    title: "Long evening walk and weather commentary",
    images: [
      "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80",
    ],
    notes: "Usually becomes a full diplomatic summit about ice cream choices.",
  },
  {
    season: "autumn",
    dayOfWeek: 3,
    startHour: 19,
    endHour: 22,
    title: "Board games and tactical snacks",
    images: [
      "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1200&q=80",
    ],
    notes:
      "Expect rule clarifications, dramatic pauses, and a lot of diplomacy.",
  },
  {
    season: "winter",
    dayOfWeek: 6,
    startHour: 10,
    endHour: 13,
    title: "Blanket armor and slow coding",
    images: [
      "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=80",
    ],
    notes: "Tea is mandatory. Ambition is negotiable.",
  },
];

const exampleTrackerEvents = [
  {
    date: "2026-04-12",
    startAt: "2026-04-12T09:00",
    endAt: "2026-04-12T23:00",
    title: "Website launch day",
    images: [
      "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80",
    ],
    notes:
      "The schedule is suspended while the birthday site is celebrated in public.",
  },
  {
    date: "2026-04-18",
    startAt: "2026-04-18T10:00",
    endAt: "2026-04-18T23:00",
    title: "Birthday main character day",
    images: [
      "https://images.unsplash.com/photo-1464349153735-7db50ed83c84?auto=format&fit=crop&w=1200&q=80",
    ],
    notes:
      "All normal tasks are replaced with cake logistics and selective availability.",
  },
  {
    date: "2026-04-19",
    startAt: "2026-04-19T12:00",
    endAt: "2026-04-19T14:00",
    title: "Lunch with friends",
    images: [
      "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80",
    ],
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

async function upsertRecord(collectionName, filter, record) {
  try {
    const existing = await pb
      .collection(collectionName)
      .getFirstListItem(filter);
    await pb.collection(collectionName).update(existing.id, record);
    console.log(`Updated seed record in ${collectionName}: ${filter}`);
  } catch {
    await pb.collection(collectionName).create(record);
    console.log(`Created seed record in ${collectionName}: ${filter}`);
  }
}

async function seedExampleData() {
  for (const slot of exampleTrackerActivities) {
    await upsertRecord(
      "tracker_activities",
      `season = \"${slot.season}\" && dayOfWeek = ${slot.dayOfWeek} && startHour = ${slot.startHour} && endHour = ${slot.endHour} && title = \"${slot.title.replaceAll('"', '\\"')}\"`,
      slot,
    );
  }

  for (const event of exampleTrackerEvents) {
    const timeFilter = event.startAt ? ` && startAt = "${event.startAt}"` : "";

    await upsertRecord(
      "tracker_events",
      `date = \"${event.date}\"${timeFilter} && title = \"${event.title.replaceAll('"', '\\"')}\"`,
      event,
    );
  }
  for (const message of exampleGuestbookMessages) {
    await upsertRecord(
      "guestbook_messages",
      `createdAt = \"${message.createdAt}\" && authorName = \"${message.authorName.replaceAll('"', '\\"')}\"`,
      message,
    );
  }

  console.log("Seeded example PocketBase data.");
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
      numberField("dayOfWeek", true, { min: 0, max: 6, onlyInt: true }),
      numberField("startHour", true, { min: 0, max: 23, onlyInt: true }),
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

  await seedExampleData();

  console.log("PocketBase bootstrap complete.");
}

main().catch((error) => {
  console.error("Bootstrap failed:", error?.message || error);
  process.exit(1);
});
