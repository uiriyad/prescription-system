/** Single source of design tokens. Change the theme here only. */
export const tokens = {
  color: {
    white: "#FFFFFF",
    green: "#8CC63F",      // primary: main buttons, active states
    pine: "#3E6B12",       // brand text on light green, links
    dark: "#2A2D2B",       // dark buttons and surfaces
    orange: "#F37021",     // attention: badges, callouts, network history
    orangeInk: "#B8500F",  // orange text on white
    orangeSoft: "#FEF3EA",
    charcoal: "#1C1F1D",   // text
    alert: "#D92D20",      // allergy / do-not-give ONLY
    alertSoft: "#FEF0EF",
    greenSoft: "#F1F8E6",
    line: "#E6E7E3",
    muted: "#5F665F",
  },
  font: {
    en: "'DM Sans', 'Inter', system-ui, sans-serif",
    bn: "'Hind Siliguri', 'DM Sans', system-ui, sans-serif",
  },
  radius: { sm: "6px", md: "10px", lg: "16px" },
  space: { 1: "4px", 2: "8px", 3: "12px", 4: "16px", 5: "24px", 6: "32px", 7: "48px" },
  text: { body: "16px", doctor: "17px", small: "13px", h1: "28px", h2: "22px" },
} as const;
