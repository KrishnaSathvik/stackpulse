// Colours of the seven themes, shared by the report and the yearly recap.
//
//   bg / surface / surfaceAlt   page, card, panel
//   accent, label, button       bars, small headings, the main button
//   headline                    the big number
//   glow                        how strong the light in the top corner is
//   tools                       one shade per tool, most used first. Neighbours alternate light and
//                               dark so they stay apart in the ring, and the name is always beside them.
//   days                        four shades for an active day, least to most
export const FONT = "Inter, 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif";

const GREEN_ON_DARK = ['#14532D', '#15803D', '#22C55E', '#4ADE80'];
const GREEN_ON_TINT = ['#1A6B3A', '#1D9048', '#2BC765', '#7DEDA6'];   // for panels that are not neutral black
const GREEN_ON_LIGHT = ['#8FE3A8', '#3CC865', '#1F9A48', '#14602F'];

const themes = {
  dark: {
    bg: '#000000', surface: '#0A0A0A', surfaceAlt: '#141414', border: '#262626', borderAccent: '#3A3A3A',
    text: '#FFFFFF', textMuted: '#A3A3A3', accent: '#3B82F6', label: '#60A5FA', button: '#2563EB', onAccent: '#FFFFFF', headline: '#FFFFFF',
    glow: 0.14, tools: ['#3B82F6', '#DEF2FC', '#4C6C98', '#75BFE3', '#7F90AE', '#006ACA', '#1CA6D9', '#BBD3F2'], days: GREEN_ON_DARK,
  },
  light: {
    bg: '#F5F5F5', surface: '#FFFFFF', surfaceAlt: '#FAFAFA', border: '#E5E5E5', borderAccent: '#D4D4D4',
    text: '#0A0A0A', textMuted: '#636363', accent: '#2563EB', label: '#2563EB', button: '#2563EB', onAccent: '#FFFFFF', headline: '#0A0A0A',
    glow: 0.06, tools: ['#2563EB', '#0F1621', '#4B7391', '#7D90AE', '#2D7498', '#2992F2', '#014BAE', '#002C56'], days: GREEN_ON_LIGHT,
  },
  // Deep space: navy and periwinkle
  cosmic: {
    bg: '#04070F', surface: '#090E1A', surfaceAlt: '#111829', border: '#212B42', borderAccent: '#344261',
    text: '#F4F7FF', textMuted: '#A0AECB', accent: '#7C8CFF', label: '#A5B1FF', button: '#5564E8', onAccent: '#FFFFFF', headline: '#FFFFFF',
    glow: 0.12, tools: ['#7C8CFF', '#EEECFF', '#5E6C9A', '#AABFDE', '#325CE3', '#8E8AAC', '#815CEE', '#3781C7'], days: GREEN_ON_TINT,
  },
  // Embers: warm charcoal and one orange
  forge: {
    bg: '#0A0807', surface: '#110E0C', surfaceAlt: '#1A1613', border: '#2F2823', borderAccent: '#4A3F37',
    text: '#FFF9F3', textMuted: '#B9AA9D', accent: '#F9812A', label: '#FDA761', button: '#C2540A', onAccent: '#FFFFFF', headline: '#FFFFFF',
    glow: 0.09, tools: ['#F9812A', '#FAECDD', '#81654E', '#D3B99C', '#CB5300', '#B38F7F', '#C27F22', '#FEB763'], days: ['#6E3510', '#A34B12', '#DE6812', '#FDA45B'],
  },
  // Ice: white and sky blue
  arctic: {
    bg: '#EAF2FA', surface: '#FFFFFF', surfaceAlt: '#F4F9FE', border: '#D7E5F3', borderAccent: '#BBD2E8',
    text: '#0B2239', textMuted: '#4D6782', accent: '#0284C7', label: '#0369A1', button: '#0369A1', onAccent: '#FFFFFF', headline: '#0B2239',
    glow: 0.08, tools: ['#0284C7', '#0C2A42', '#5F90B8', '#28515D', '#6D8AA3', '#276089', '#046F87', '#28343F'], days: GREEN_ON_LIGHT,
  },
  // Forest: near-black green
  verdant: {
    bg: '#050906', surface: '#0A100C', surfaceAlt: '#121B15', border: '#223028', borderAccent: '#34493C',
    text: '#F3FBF5', textMuted: '#A0B5A7', accent: '#22C55E', label: '#5BDC8B', button: '#15803D', onAccent: '#FFFFFF', headline: '#FFFFFF',
    glow: 0.08, tools: ['#22C55E', '#E2F4E8', '#507564', '#A1C8B5', '#3B9423', '#87FB6D', '#28E9A9', '#7F977A'], days: GREEN_ON_TINT,
  },
  // Night city: near-black violet and one pink
  neon: {
    bg: '#08050C', surface: '#0F0A15', surfaceAlt: '#191122', border: '#30223D', borderAccent: '#4B365E',
    text: '#FDF8FF', textMuted: '#BBA8C8', accent: '#E066F5', label: '#EE9BFB', button: '#A62BBD', onAccent: '#FFFFFF', headline: '#FFFFFF',
    glow: 0.1, tools: ['#E066F5', '#F1EBFD', '#706585', '#AFA4C6', '#8A4ADA', '#F1AAF7', '#AC69B2', '#A97CF0'], days: ['#632078', '#9434AE', '#C955E2', '#F3B8FD'],
  },
};

export const themeStyle = (name) => (Object.hasOwn(themes, name || '') ? themes[name] : themes.dark);
