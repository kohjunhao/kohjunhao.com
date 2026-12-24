export const KINDS = {
  build: "Build",
  write: "Write",
  research: "Research",
  print: "Print",
  video: "Video",
  home: "Home",
  invest: "Invest",
} as const;

export type Kind = keyof typeof KINDS;

export type LogEntry = {
  /** ISO day the thing shipped. For work that ran several days, the first day. */
  date: string;
  /** Last day, for work that ran several days. */
  until?: string;
  kind: Kind;
  title: string;
  deck: string;
  /** A public link, when one exists. */
  href?: string;
  /** File name under /public/log, without the extension. */
  image?: string;
  /** How it ended, when "Shipped" would be untrue or less than the whole story. */
  status?: Status;
  /** How large its vessel is drawn. Left out, it is guessed from the length of the write-up. */
  size?: "small" | "medium" | "large";
};

export type Status = "Merged" | "Missed" | "Stopped" | "Failed again" | "Never shipped" | "Since beaten";

const FULLMARKS = "https://fullmarks.sg";

// Newest first. Every line here has to be true and safe to publish:
// no client or operator names, no money, health or address details.
export const log: LogEntry[] = [
  {
    date: "2026-12-25",
    kind: "build",
    title: "New front page",
    deck: "A desk by a window over Singapore harbour in 1828. The time and the rain are real.",
    size: "large",
  },
  {
    date: "2026-11-13",
    kind: "build",
    title: "Put an 1828 harbour on the front page",
    deck: "It's an old engraving of Singapore, and it follows the real time of day here.",
  },
  {
    date: "2026-11-12",
    kind: "build",
    title: "Rebuilt this site, then scrapped it",
    deck: "I tried turning the log into an airport departures board. It never went live.",
    status: "Never shipped",
  },
  {
    date: "2026-11-06",
    until: "2026-11-07",
    kind: "research",
    title: "Hunted for the bitcoin hidden in a French book",
    deck: "The author of a 2024 book about energy and money hid a 24 word wallet phrase inside it. I wrote a solver and tried everything the ebook allows. No luck. The clues I'm missing are in pictures that only the first print has.",
    status: "Missed",
  },
  {
    date: "2026-10-13",
    kind: "build",
    title: "Redesigned the Groundcrew Robotics site",
    deck: "The home page, the research and the notes now share one quieter design.",
    href: "https://groundcrewrobotics.com",
    size: "medium",
  },
  {
    date: "2026-10-03",
    until: "2026-10-12",
    kind: "build",
    title: "Got fixes merged into three open source projects",
    deck: "Small patches to Cloudflare's workers-sdk, LiteLLM and OpenLogi. One quiets some noisy Docker errors, one adds a missing header, and one deals with a mouse that comes back from sleep under a new name.",
    href: "https://github.com/kohjunhao",
    status: "Merged",
  },
  {
    date: "2026-10-02",
    kind: "research",
    title: "How to bring a robot into Southeast Asia",
    deck: "A guide to the duties, licences and radio approvals in each country, what a robot needs to cope with the heat and the lifts, and which robots are already working here.",
    href: "https://groundcrewrobotics.com/research",
  },
  {
    date: "2026-10-01",
    kind: "build",
    title: "Rebuilt this site",
    deck: "The old front page had eight sections and a spinning top. I replaced it with a list of what I'd made.",
  },
  {
    date: "2026-10-01",
    kind: "build",
    title: "You can now try FullMarks without an account",
    deck: "FullMarks marks Singapore exam answers against the mark scheme. You can now get an answer marked before you sign up. I also added four subject pages and three chapter guides.",
    href: FULLMARKS,
    image: "fullmarks",
  },
  {
    date: "2026-10-01",
    kind: "invest",
    title: "Added five companies to my portfolio",
    deck: "Nous Research, Dyna Robotics, Acier, Replit and Atoms.",
    href: "/investments",
  },
  {
    date: "2026-09-30",
    kind: "build",
    title: "Gave all my coding agents the same rules",
    deck: "They now share one instructions file and one skills folder, so I only have to change things once.",
  },
  {
    date: "2026-09-27",
    until: "2026-09-28",
    kind: "build",
    title: "Groundcrew Robotics gets a film and a research section",
    deck: "Groundcrew helps robot makers sell in Southeast Asia. It now has a 40 second film and a place for our research.",
    href: "https://groundcrewrobotics.com",
    image: "groundcrew",
  },
  {
    date: "2026-09-26",
    until: "2026-09-30",
    kind: "print",
    title: "Queued up a cable winder, a hanger organiser and two more prints",
    deck: "All for the Bambu P2S.",
  },
  {
    date: "2026-09-25",
    kind: "write",
    title: "Wrote a robotics primer",
    deck: "How humanoids and service robots work, who makes them and what the parts cost. Eighteen chapters, with drawings and sources.",
    href: "https://groundcrewrobotics.com/research/primer",
    image: "robotics-primer",
  },
  {
    date: "2026-09-24",
    kind: "video",
    title: "Made a launch video for Yuzu Money",
    deck: "Thirty seconds, six scenes, cut to the beat.",
    href: "https://yuzu.money",
    image: "yuzu-video",
  },
  {
    date: "2026-09-17",
    kind: "build",
    title: "Built a downloader for my saved videos",
    deck: "I had a very long list of links. Paste them in and it downloads what it can, then tells you which ones failed.",
  },
  {
    date: "2026-09-09",
    until: "2026-09-11",
    kind: "build",
    title: "Made two chance games for the browser",
    deck: "I worked out the maths first, so a simulator can check the house edge before anyone plays.",
  },
  {
    date: "2026-09-07",
    kind: "build",
    title: "Built a bot that sends X posts to Telegram",
    deck: "Tell it which accounts to follow and their new posts show up in your chat.",
  },
  {
    date: "2026-09-06",
    kind: "build",
    title: "Rebuilt my memecoin bot",
    deck: "I wrote my trading rules down properly, and the bot sticks to them.",
    size: "medium",
  },
  {
    date: "2026-09-04",
    kind: "build",
    title: "Launched NKHY",
    deck: "A memecoin paired to a stock, with its own site.",
    href: "https://nkhynix.com",
    image: "nkhy",
    size: "large",
  },
  {
    date: "2026-08-29",
    kind: "home",
    title: "Fixed the wifi at home",
    deck: "One router, new settings.",
  },
  {
    date: "2026-08-28",
    kind: "research",
    title: "Listened for the 52 hertz whale",
    deck: "It's a whale that sings at a pitch no other whale uses. I got through 396 days of underwater recordings from Monterey Bay before I stopped. Its call has been getting lower over the years, which makes it harder to find.",
    status: "Stopped",
  },
  {
    date: "2026-08-28",
    kind: "research",
    title: "Tested six theories of how eels navigate",
    deck: "I ran them against the tracks of 106 real eels. They don't just drift. Holding one compass heading explains the tracks as well as steering for a destination does.",
    image: "eel",
  },
  {
    date: "2026-08-28",
    kind: "home",
    title: "Drew my home lab before buying any of it",
    deck: "A 3D drawing you can spin around, with a parts list.",
  },
  {
    date: "2026-08-26",
    kind: "write",
    title: "Wrote eight guides to adult admin",
    deck: "Retirement savings, tax, wills, cars, renovation, banking, healthcare and so on. I checked every number against an official source.",
  },
  {
    date: "2026-08-25",
    kind: "write",
    title: "Went through all my insurance without an agent",
    deck: "I read every policy I have, then wrote up how to do it yourself.",
  },
  {
    date: "2026-08-25",
    kind: "build",
    title: "Turned my phone into a trackpad for my Mac",
    deck: "It's a web page, so there's nothing to install. It moves the cursor, types, plays and pauses, and takes dictation.",
  },
  {
    date: "2026-08-24",
    kind: "build",
    title: "Made my TV take orders from the terminal",
    deck: "One command turns it on, changes the volume or puts a dashboard up.",
  },
  {
    date: "2026-08-21",
    kind: "build",
    title: "Added General Paper and H2 Economics to FullMarks",
    deck: "470 General Paper essays and the Economics essay paper, on the same day.",
    href: FULLMARKS,
  },
  {
    date: "2026-08-19",
    kind: "build",
    title: "Added primary school to FullMarks",
    deck: "PSLE Maths and Science.",
    href: FULLMARKS,
    size: "large",
  },
  {
    date: "2026-08-17",
    kind: "write",
    title: "Took apart how fast casino games work",
    deck: "A slide deck in English and Chinese.",
  },
  {
    date: "2026-08-14",
    kind: "home",
    title: "Wrote a script to tidy my home folder",
    deck: "And a second script that undoes it.",
  },
  {
    date: "2026-08-12",
    kind: "research",
    title: "Got to number 1 on Paradigm's RSI Simulator",
    deck: "I played as @0xVega and got to 127.70 months, 12.5 more than the previous record. Someone has beaten it since.",
    href: "https://www.paradigm.xyz/puzzles/rsi",
    status: "Since beaten",
  },
  {
    date: "2026-08-06",
    until: "2026-08-14",
    kind: "print",
    title: "Tried to 3D print a butterfly knife trainer",
    deck: "It's a plastic practice knife. Six versions so far, and it still doesn't work.",
    status: "Failed again",
  },
  {
    date: "2026-08-06",
    kind: "build",
    title: "Added homework to FullMarks",
    deck: "Teachers can set it and sign off the marking.",
    href: FULLMARKS,
  },
  {
    date: "2026-07-31",
    kind: "build",
    title: "Built a log for custody transfers",
    deck: "It writes down every transfer and its compliance check in a spreadsheet.",
  },
  {
    date: "2026-07-30",
    until: "2026-07-31",
    kind: "write",
    title: "Started ten primers in one night",
    deck: "Cars, home robotics, gardening, astronomy, materials, energy, control systems, distribution, building science and capital structure. I wrote each one to learn the subject.",
    href: "https://garden-primer.vercel.app",
    image: "primer-garden",
  },
  {
    date: "2026-07-27",
    kind: "build",
    title: "Fixed a mouse that wouldn't connect",
    deck: "An open source driver couldn't see my mouse over Bluetooth. One lost message was breaking the whole connection. The fix is in the driver now.",
    href: "https://github.com/AprilNEA/OpenLogi/pull/469",
    image: "openlogi",
    status: "Merged",
  },
  {
    date: "2026-07-18",
    kind: "build",
    title: "Animated the FullMarks landing page",
    deck: "Twenty seconds, drawn by the page itself instead of a video.",
    href: FULLMARKS,
  },
  {
    date: "2026-07-16",
    kind: "research",
    title: "Looked into who deposits at crypto casinos",
    deck: "I followed the wallets that deposit at six big ones: which exchanges they come from, which bridges they use and how many of them play at more than one.",
  },
  {
    date: "2026-07-06",
    kind: "write",
    title: "Humanity's Last Ledger",
    deck: "Four long essays about money you don't have to trust anyone for.",
    href: "https://last-ledger.vercel.app",
    image: "last-ledger",
    size: "large",
  },
  {
    date: "2026-06-25",
    kind: "invest",
    title: "My portfolio reached 82 companies",
    deck: "I added eleven at once.",
    href: "/investments",
  },
  {
    date: "2026-06-24",
    kind: "write",
    title: "My view on the robotics landscape",
    deck: "A long essay, as a site and a PDF.",
    href: "https://robotics-landscape.vercel.app",
    image: "robotics-landscape",
    size: "large",
  },
  {
    date: "2026-05-25",
    kind: "build",
    title: "Put the state of the world on one page",
    deck: "Fifty small charts, from eight areas.",
    href: "/projects/state-of-world",
    image: "state-of-world",
    size: "large",
  },
  {
    date: "2026-04-22",
    until: "2026-04-23",
    kind: "build",
    title: "Built a blackjack simulator",
    deck: "It plays millions of hands with the rules you pick and shows what happens to your money.",
    href: "/projects/blackjack",
    image: "blackjack",
  },
  {
    date: "2026-04-22",
    kind: "build",
    title: "First version of this site",
    deck: "Nine pages on day one. I was on version 12 by the next day.",
    size: "medium",
  },
];
