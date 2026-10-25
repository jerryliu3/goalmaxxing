export interface MobilePrinciple {
  title: string;
  detail?: string;
  test: string;
}

/** Same wording as `docs/ux/goalmaxxing-mobile-first-study.md` §8. */
export const MOBILE_PRINCIPLES: MobilePrinciple[] = [
  {
    title: "Design the hundredth open, one-handed.",
    detail: "The first viewport answers “what should I do now?” and the primary action sits in the lower-middle band.",
    test: "Can you complete the next session with one thumb within two seconds of opening?",
  },
  {
    title: "Tabs are places, and each keeps its stack.",
    detail:
      "Three to five destinations; actions live in a center action, the content or a toolbar. Re-tapping a tab pops to root, then scrolls to top.",
    test: "Switch tabs mid-drill and come back; are you where you left?",
  },
  {
    title: "Glance → card → detail → deep dive.",
    test: "Is any fact more than three taps from a tab root?",
  },
  {
    title: "Every object is a door.",
    detail: "If it shows a fact, touching it explains or acts on that fact.",
    test: "Tap everything; does anything do nothing?",
  },
  {
    title: "Pick the container by the job.",
    detail:
      "Push to go deeper, a sheet for a task in context, full screen for a focused flow, zoom when the object becomes the page.",
    test: "Does any dialog sit in the middle of the screen?",
  },
  {
    title: "Direct manipulation beats forms, and every gesture has a button.",
    test: "Can every gesture also be done with a visible control?",
  },
  {
    title: "Feedback is instant, physical and proportional.",
    test: "Does every touch change something within 100 ms, and does finishing a week feel different from ticking one session?",
  },
  {
    title: "Charts are earned: number first, preview second, interactive third.",
    test: "Does every chart have a takeaway sentence and the same shape at every level?",
  },
  {
    title: "One screen, one question; sections in order of urgency.",
    test: "Read only the section titles; do they tell the story of the screen?",
  },
  {
    title: "Content is the layer; chrome recedes.",
    test: "How much of the first viewport is chrome?",
  },
  {
    title: "State survives and recovers.",
    detail: "Draft vs saved is explicit, undo is one tap away, and recovery is replanning, not shame.",
    test: "Background the app mid-edit; what is lost?",
  },
  {
    title: "Extend beyond the app.",
    detail:
      "Widgets, Live Activities and notification actions use the same hierarchy and open at the right place.",
    test: "Can today's next session be seen and completed without opening the app?",
  },
];
