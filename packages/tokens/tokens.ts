/** Single source of design tokens. Change the theme here only. */
export const tokens = {
  color: {
    white: "#FFFFFF",
    primary: "#F27925",    // primary: main buttons, focus, current item
    primarySoft: "#FEF8F3",
    green: "#9CD653",      // accent: success, synced, done
    pine: "#5E9A2C",       // brand text on light green, links
    dark: "#363636",       // dark buttons and surfaces
    orange: "#F27925",     // attention: badges, callouts, network history
    orangeInk: "#F27925",  // orange text on white
    orangeSoft: "#FEF8F3",
    charcoal: "#333333",   // text
    alert: "#D92D20",      // allergy / do-not-give ONLY
    alertSoft: "#FEF0EF",
    greenSoft: "#F5FCEB",
    line: "#ECECEC",
    muted: "#737373",
  },
  font: {
    en: "'DM Sans', 'Inter', system-ui, sans-serif",
    bn: "'Hind Siliguri', 'DM Sans', system-ui, sans-serif",
  },
  radius: { sm: "4px", md: "4px", lg: "4px" },
  space: { 1: "4px", 2: "8px", 3: "12px", 4: "16px", 5: "24px", 6: "32px", 7: "48px" },
  text: { body: "16px", doctor: "17px", small: "13px", h1: "28px", h2: "22px" },
} as const;
