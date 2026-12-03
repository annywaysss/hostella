// One place that describes every screen: URL, label, icon, banner photo and who can see it.
// Photos are from Unsplash (https://unsplash.com/license: free to use). We link to them
// directly; if one ever fails to load, the blue gradient behind it still looks fine.

export const photo = (id, w = 1400) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

export const PHOTOS = {
  campus: "1760111085279-6c4b6d831acc",
  campus2: "1576495199011-eb94736d05d6",
  tools: "1562259929-b4e1fd3aef09",
  travel: "1677325453685-5b85031869b2",
  money: "1709880945165-d2208c6ad2ec",
  room: "1768077712695-25e3a69b4dc7",
  food: "1623428187969-5da2dcea5ebf",
  friends: "1582298538104-fe2e74c27f59",
  study: "1505330622279-bf7d7fc918f4",
  cozy: "1564273795917-fe399b763988",
  party: "1513625047154-f390b1b0df20",
};

// audience: "student" | "staff" | "all"
export const PAGES = [
  {
    path: "/home",
    audience: "student",
    label: "Home",
    icon: "🏠",
    title: "Home",
    subtitle: "Everything about your hostel life, in one place",
    photo: PHOTOS.campus,
  },
  {
    path: "/dashboard",
    audience: "staff",
    label: "Dashboard",
    icon: "📊",
    title: "Dashboard",
    subtitle: "A live look at the hostel today",
    photo: PHOTOS.campus2,
  },
  {
    path: "/complaints",
    audience: "all",
    label: "Complaints",
    icon: "🛠️",
    title: "Complaints",
    subtitle: "Report a problem and we'll sort it out. AI sets the priority",
    desc: "Report issues",
    photo: PHOTOS.tools,
  },
  {
    path: "/outpass",
    audience: "all",
    label: "Outpass",
    icon: "🎒",
    title: "Outpass",
    subtitle: "Going out? Request, approve and track outpasses",
    desc: "Request to go out",
    photo: PHOTOS.travel,
  },
  {
    path: "/fees",
    audience: "all",
    label: "Fees",
    icon: "💳",
    title: "Fees",
    subtitle: "Dues, payments and receipts",
    desc: "Pay your dues",
    photo: PHOTOS.money,
  },
  {
    path: "/rooms",
    audience: "all",
    label: "Rooms",
    icon: "🛏️",
    title: "Rooms",
    subtitle: "Beds, occupants and allotments",
    desc: "Find a bed",
    photo: PHOTOS.room,
  },
  {
    path: "/mess",
    audience: "all",
    label: "Mess",
    icon: "🍛",
    title: "Mess",
    subtitle: "This week's menu. Skip a meal and cut food waste",
    desc: "Menu & meal skips",
    photo: PHOTOS.food,
  },
  {
    path: "/visitors",
    audience: "all",
    label: "Visitors",
    icon: "🤝",
    title: "Visitors",
    subtitle: "Pre-register guests and check them in with an OTP",
    desc: "Guests & OTP",
    photo: PHOTOS.friends,
  },
  {
    path: "/events",
    audience: "all",
    label: "Events",
    icon: "🎉",
    title: "Events",
    subtitle: "Parties, festivals and a gallery of past events",
    desc: "Parties & gallery",
    photo: PHOTOS.party,
  },
  {
    path: "/assistant",
    audience: "all",
    label: "AI Assistant",
    icon: "✨",
    title: "AI Assistant",
    subtitle: "Ask about rules, timings and more",
    desc: "Ask anything",
    photo: PHOTOS.study,
  },
];

// Only the home screens open with the big photo banner; everything else gets a slim header
export const hasBanner = (page) => page?.path === "/home" || page?.path === "/dashboard";

export const pagesFor = (staff) =>
  PAGES.filter((p) => p.audience === "all" || p.audience === (staff ? "staff" : "student"));

export const homePath = (staff) => (staff ? "/dashboard" : "/home");
