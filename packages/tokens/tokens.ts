/** Single source of design tokens. Change the theme here only. */
export const tokens = {
  color: {
    white: "#FFFFFF",
    green: "#1FC690",      // primary: buttons, highlights, active states
    pine: "#0C4733",       // headers, sidebar, dark surfaces
    charcoal: "#06150F",   // text, dark mode background
    alert: "#D92D20",      // allergy / do-not-give ONLY
    alertSoft: "#FEF0EF",
    greenSoft: "#E8F9F2",
    line: "#E3E8E5",
    muted: "#5B6B64",
  },
  font: {
    en: "'Inter', system-ui, sans-serif",
    bn: "'Hind Siliguri', 'Inter', system-ui, sans-serif",
  },
  radius: { sm: "6px", md: "10px", lg: "16px" },
  space: { 1: "4px", 2: "8px", 3: "12px", 4: "16px", 5: "24px", 6: "32px", 7: "48px" },
  text: { body: "16px", doctor: "17px", small: "13px", h1: "28px", h2: "22px" },
} as const;
