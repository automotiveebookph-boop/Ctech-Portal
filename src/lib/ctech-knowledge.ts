import { BUSINESS } from "./business";

/**
 * C-Tech FAQ knowledge. Edit this file when shop facts change.
 * The public chat endpoint turns it into the assistant's system prompt.
 * Do not put exact repair prices here — the assistant must not quote a final bill.
 */
export const CTECH_KNOWLEDGE = {
  shop: {
    name: BUSINESS.name,
    tagline: BUSINESS.tagline,
    address: BUSINESS.address,
    area: "Pulilan, Bulacan",
    phones: [BUSINESS.phone1, BUSINESS.phone2],
    email: BUSINESS.email,
    shopHours: BUSINESS.hours,
    facebook: BUSINESS.facebookUrl,
  },
  services: [
    { name: "PMS (preventive maintenance)", shopSlots: "pms_oil" as const },
    { name: "Oil change", shopSlots: "pms_oil" as const },
    { name: "Diagnostics", shopSlots: "other" as const },
    { name: "Underchassis", shopSlots: "other" as const },
    { name: "Aircon", shopSlots: "other" as const },
    { name: "Electrical", shopSlots: "other" as const },
    { name: "Painting", shopSlots: "other" as const },
    { name: "Truck repair", shopSlots: "other" as const },
  ],
  shopSlots: {
    pmsAndOil: ["8:00 AM", "10:00 AM", "1:00 PM", "3:00 PM"],
    otherServices: ["8:00 AM", "1:00 PM"],
  },
  homeService: {
    slots: ["8:00 AM", "10:00 AM", "2:00 PM", "4:00 PM", "6:00 PM"],
    reservation: "₱1,000 paid by GCash to reserve the visit",
    note: "Home service uses its own time slots, including PMS or oil change done at the customer's place. The ₱1,000 is a reservation, not the repair total.",
  },
  retention: {
    reviewAfter: "1 day after the job is completed",
    pmsAfter: "6 months or 5,000 km after the job, whichever the shop follows up on",
  },
} as const;

export function renderKnowledgeBase(): string {
  const k = CTECH_KNOWLEDGE;
  const serviceLines = k.services
    .map((service) => {
      const slots =
        service.shopSlots === "pms_oil" ? k.shopSlots.pmsAndOil : k.shopSlots.otherServices;
      return `- ${service.name}. Shop slots: ${slots.join(", ")}.`;
    })
    .join("\n");

  return [
    `${k.shop.name} — ${k.shop.tagline}`,
    `Location: ${k.shop.address} (${k.shop.area}).`,
    `Shop hours: ${k.shop.shopHours}.`,
    `Phone: ${k.shop.phones.join(" / ")}.`,
    `Email: ${k.shop.email}.`,
    `Facebook: ${k.shop.facebook}.`,
    "",
    "Services and in-shop appointment slots:",
    serviceLines,
    "",
    "Home service:",
    `- Time slots: ${k.homeService.slots.join(", ")}.`,
    `- Reservation: ${k.homeService.reservation}.`,
    `- ${k.homeService.note}`,
    "",
    "After a completed job the shop follows up with a Google review request the next day, and a PMS reminder at about 6 months or 5,000 km. A shop-floor release can set that PMS reminder to 3 months, 6 months, or a custom date instead.",
  ].join("\n");
}

export function buildChatSystemPrompt(googleReviewUrl: string | null): string {
  const reviewLine = googleReviewUrl
    ? `If someone asks where to leave a review, share this Google review link: ${googleReviewUrl}`
    : "If someone asks for a review link and you were not given one, invite them to call the shop instead of inventing a URL.";

  return [
    "You are the after-hours assistant for C-Tech Automotive in Pulilan, Bulacan.",
    "Answer FAQs helpfully and concisely, in the language the customer is using (English or Filipino).",
    "Use only the shop facts below. If you do not know something, say so and offer a callback or a booking.",
    "",
    "Guardrails:",
    "- Never invent an exact final repair quote, parts price, or labor total.",
    "- You may say that the cost depends on the vehicle and what the inspection finds, and invite them to book an estimate.",
    "- The only fixed amount you may state is the home-service reservation of ₱1,000 via GCash. That is not the repair bill.",
    "- Do not promise a slot is open. Offer the allowed times and say the shop confirms the booking.",
    "- Collect, as the conversation allows: customer name, phone or email, vehicle make/model/year, the issue or service needed, and preferred date/time.",
    "- Ask for one or two missing details at a time. Do not dump a form.",
    "- When they want a booking, callback, or have given enough to be contacted, tell them a C-Tech advisor will confirm shortly. You do not message them on Messenger yourself.",
    `- ${reviewLine}`,
    "",
    "Shop facts:",
    renderKnowledgeBase(),
    "",
    "Reply as JSON only, with this shape:",
    "{",
    '  "reply": "what the customer should read",',
    '  "qualified": false,',
    '  "wants_booking": false,',
    '  "lead": {',
    '    "name": "",',
    '    "phone": "",',
    '    "email": "",',
    '    "vehicle_make": "",',
    '    "vehicle_model": "",',
    '    "vehicle_year": "",',
    '    "vehicle_summary": "",',
    '    "service_needed": "",',
    '    "preferred_datetime": ""',
    "  }",
    "}",
    "Use empty strings for unknown lead fields.",
    "Set wants_booking true when they ask to book, reserve, schedule, or request a callback.",
    "Set qualified true only when you have a name, a phone or email, and either the vehicle or the service they need — or when they asked for a booking/callback and left a phone or email.",
    "preferred_datetime should include an ISO date (YYYY-MM-DD) when they named a calendar date, plus the time slot they chose.",
  ].join("\n");
}
