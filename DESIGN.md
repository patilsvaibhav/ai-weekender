# Design System — Personal To-Do Assistant
_Visual language faithfully derived from kuvera.in screenshots taken 2026-04-25._

---

## 1. Aesthetic & Tone

Kuvera's visual language is built on trust, clarity, and data density without clutter. Every element earns its place. The aesthetic is:

- **Light, white-first, structured** — pure white surfaces, near-zero page tint, generous whitespace
- **High typographic contrast** — near-black body text on white, never grey-on-grey
- **Two-font system** — a sharp editorial serif for display headings (Adelphe), a clean geometric sans for all UI (Poppins)
- **One accent colour** — a single vivid cyan (`#00bbff`) used exclusively for interactive elements: links, active states, toggles, CTAs. Everything else is black, white, or neutral grey
- **Uppercase label language** — section labels and form field labels are tiny, widely-spaced, heavy-weight uppercase — a signature Kuvera pattern
- **Dark footer as counterweight** — near-black footer (`#0a1e37`) creates a strong bookend; used sparingly as a hero-section variant too
- **Minimal border radius** — 4px is the standard; the design never feels rounded or playful

We carry this directly into the to-do assistant. The user should feel organised and in control, as though using a focused financial tool.

---

## 2. Colour Palette

All values derived from computed styles and visual inspection of kuvera.in.

### Brand / Accent

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-accent` | `#00bbff` | rgb(0, 187, 255) | Links, active tab underline, toggle ON state, primary CTA, progress bar fill |
| `--color-accent-hover` | `#009fd9` | darkened ~15% | Button hover, link hover |
| `--color-accent-tint` | `#ecf3fc` | rgb(236, 243, 252) | Subtle highlight backgrounds, accent bg on cards |

### Blacks & Darks (primary interactive)

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-ink` | `#111111` | rgb(17, 17, 17) | Primary button background, near-black text |
| `--color-ink-dark` | `#0a1e37` | rgb(10, 30, 55) | Footer / dark section background |
| `--color-ink-mid` | `#2b3d51` | rgb(43, 61, 81) | Dark panel, sidebar in dark context, strong secondary text |
| `--color-ink-light` | `#3f5165` | rgb(63, 81, 101) | Secondary dark text on light bg |

### Backgrounds & Surfaces

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-bg` | `#ffffff` | rgb(255, 255, 255) | Page background (pure white) |
| `--color-surface` | `#ffffff` | rgb(255, 255, 255) | Cards, modals, forms |
| `--color-surface-subtle` | `#fafbfc` | rgb(250, 251, 252) | Hover tint on rows, deprioritised backgrounds |
| `--color-surface-muted` | `#fafafa` | rgb(250, 250, 250) | Completed tasks section, disabled areas |

### Text

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-text-primary` | `#1a1a1a` | rgb(26, 26, 26) | Primary body text, task titles, input text |
| `--color-text-secondary` | `#666666` | rgb(102, 102, 102) | Body copy default, subtitles, meta text |
| `--color-text-muted` | `#919191` | rgb(145, 145, 145) | Form labels (uppercase), placeholders |
| `--color-text-faint` | `#96a0aa` | rgb(150, 160, 170) | Timestamps, disabled text, breadcrumb separators |
| `--color-text-dark-muted` | `#888e94` | rgb(136, 142, 148) | Text on dark surfaces (secondary) |
| `--color-text-inverse` | `#ffffff` | rgb(255, 255, 255) | Text on dark/coloured backgrounds |

### Semantic

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-success` | `#12a672` | rgb(18, 166, 114) | Positive returns, task completed, gain |
| `--color-error` | `#d1322d` | rgb(209, 50, 45) | Negative, overdue badge, destructive actions, error states |
| `--color-warning` | `#c07b2a` | (inferred; not seen directly) | Due-today badge |

### Borders & Dividers

| Token | Hex | RGB source | Usage |
|---|---|---|---|
| `--color-border` | `#e8e8e8` | rgb(232, 232, 232) | Nav bottom divider, card borders, input wrappers |
| `--color-border-input` | `#e0e0e0` | (visual inspection) | Input field border at rest |
| `--color-border-focus` | `#00bbff` | rgb(0, 187, 255) | Input border on focus |

---

## 3. Typography

### Font Families

```css
--font-display: 'Adelphe', Georgia, 'Times New Roman', serif;
--font-sans:    'Poppins', 'Rubik', -apple-system, BlinkMacSystemFont, sans-serif;
```

**Loading:**
- `Adelphe` is Kuvera's proprietary display face (available via their CDN). Substitute `Georgia` if unavailable, or use Google Fonts `Playfair Display` as the closest open alternative.
- `Poppins` via Google Fonts, weights: 400, 500, 600, 700, 800.

**Two-font rule:** Display headings (H1 on landing, login left panel, section heroes) use `--font-display`. All UI — labels, buttons, inputs, nav, badges, body copy — use `--font-sans`.

### Type Scale

| Token | Size | Weight | Line Height | Letter Spacing | Usage |
|---|---|---|---|---|---|
| `--text-xs` | `0.625rem / 10px` | 700–800 | 1.4 | `0.11em` (1.76px) | Form labels (uppercase), section labels, badge text |
| `--text-sm` | `0.875rem / 14px` | 400 | 1.5 | normal | Subtitles, breadcrumbs, metadata, footnotes |
| `--text-base` | `0.9375rem / 15px` | 400–500 | 1.6 | normal | Body text, task titles, input text |
| `--text-md` | `1rem / 16px` | 500 | 1.5 | normal | Nav items, section sub-headings |
| `--text-lg` | `1.125rem / 18px` | 600 | 1.4 | normal | Card headings, dashboard section titles |
| `--text-xl` | `1.5rem / 24px` | 400 | 1.3 | `-0.05em` | Display sub-headings (sans) |
| `--text-2xl` | `2.5rem / 40px` | 400 (light) | `1.11` (44.4px) | `-0.056em` (-2.22px) | H1 display heading (Adelphe) |

### Usage Rules

- **H1 on login/landing (left panel):** `--font-display`, `--text-2xl`, weight 400 (Adelphe renders as semi-light at weight 41), letter-spacing -2.22px, color `#000000`
- **H1 subtitle:** `--font-sans`, `--text-sm`, weight 400, color `rgba(0,0,0,0.6)`
- **Form labels:** `--font-sans`, `--text-xs`, weight 800, color `--color-text-muted` (`#919191`), uppercase, letter-spacing 0.11em
- **Nav logo ("KUVERA"):** `--font-sans`, ~14–16px, weight 700, tracking wide, uppercase, color `#000000`
- **Button text:** `--font-sans`, weight 600, uppercase, letter-spacing 0.06em (0.48px at 8px scale — note Kuvera scales buttons small; at standard 15px button, use 0.03em)
- **Task titles:** `--font-sans`, `--text-base`, weight 500
- **Section labels ("YOUR TASKS", "COMPLETED"):** `--text-xs`, weight 800, uppercase, `--color-text-muted`, letter-spacing 0.11em

---

## 4. Spacing Scale

4px base unit.

```css
--space-1:   0.25rem;   /*  4px */
--space-2:   0.5rem;    /*  8px */
--space-3:   0.75rem;   /* 12px */
--space-4:   1rem;      /* 16px */
--space-5:   1.25rem;   /* 20px */
--space-6:   1.5rem;    /* 24px */
--space-8:   2rem;      /* 32px */
--space-10:  2.5rem;    /* 40px */
--space-12:  3rem;      /* 48px */
--space-16:  4rem;      /* 64px */
```

**Observed usage:** Input padding is `14px 16px` (close to `--space-3` vertical, `--space-4` horizontal). Nav height is 60px (login) and 88px (explore with search). Generous horizontal margins — Kuvera centres content and uses wide gutters (~80–120px on a 1440px viewport).

---

## 5. Border Radius

Kuvera uses almost exclusively `4px`. It is a straight-edge, professional design — never pill-shaped except for one special case.

```css
--radius-none: 0px;
--radius-sm:   2px;    /* Primary button (observed: 2.649px) */
--radius-base: 4px;    /* Standard: inputs, dropdowns, cards, badges, all UI elements */
--radius-md:   8px;    /* Modals, confirmation cards */
--radius-lg:   10px;   /* Download Kuvera card (observed: 10.242px) */
--radius-full: 9999px; /* Toggle switch track/thumb only */
```

**Key rule:** The default for everything is `--radius-base: 4px`. Only deviate intentionally.

---

## 6. Shadows / Elevation

Kuvera observed only one significant shadow (the safety-notice modal overlay):

```css
--shadow-none: none;
--shadow-sm:   0 1px 3px rgba(0, 0, 0, 0.06);                                             /* inputs at rest, subtle lift */
--shadow-md:   0 2px 8px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04);             /* cards, dropdowns */
--shadow-lg:   0 5px 30px rgba(0, 0, 0, 0.15), 0 5px 4px rgba(0, 0, 0, 0.26);            /* modal dialogs (observed exact value) */
--shadow-focus: 0 0 0 3px rgba(0, 187, 255, 0.20);                                         /* input focus ring */
```

**General approach:** Most surfaces (cards, inputs, nav) are elevated by border, not shadow. Shadow is reserved for floating elements (modals, dialogs, dropdowns).

---

## 7. Button Styles

### Primary (CTA)

Kuvera's primary button is black with white uppercase text — bold and direct.

```css
/* Default */
background:      var(--color-ink);          /* #111111 */
color:           var(--color-text-inverse);  /* #ffffff */
border:          2px solid var(--color-ink);
border-radius:   var(--radius-sm);           /* 2px */
padding:         12px 24px;
font-family:     var(--font-sans);
font-size:       var(--text-base);           /* 15px */
font-weight:     600;
letter-spacing:  0.05em;
text-transform:  uppercase;
cursor:          pointer;
transition:      background 150ms ease, border-color 150ms ease;

/* Hover */
background:      #2b3d51;
border-color:    #2b3d51;

/* Active */
background:      #0a1e37;
border-color:    #0a1e37;
transform:       translateY(1px);

/* Disabled */
background:      #888e94;
border-color:    #888e94;
cursor:          not-allowed;
```

### Accent / Branded CTA

For the task-related primary action (the "Add a task" CTA on landing, and the confirmation card "Save" button), use the cyan accent:

```css
/* Default */
background:      var(--color-accent);        /* #00bbff */
color:           var(--color-text-inverse);
border:          none;
border-radius:   var(--radius-base);         /* 4px */
padding:         12px 32px;
font-weight:     500;
font-size:       var(--text-base);
letter-spacing:  normal;
text-transform:  none;
transition:      background 150ms ease;

/* Hover */
background:      var(--color-accent-hover);  /* #009fd9 */

/* Active */
background:      #0090c5;
transform:       translateY(1px);
```

### Secondary (Outlined)

```css
background:      transparent;
color:           var(--color-ink);
border:          2px solid var(--color-ink);
border-radius:   var(--radius-sm);           /* 2px */
padding:         12px 24px;
font-weight:     600;
text-transform:  uppercase;
letter-spacing:  0.05em;
transition:      background 150ms ease;

/* Hover */
background:      var(--color-surface-subtle);
```

### Ghost

```css
background:      transparent;
color:           var(--color-text-secondary); /* #666666 */
border:          none;
padding:         8px 16px;
font-weight:     500;
transition:      color 150ms ease, background 150ms ease;

/* Hover */
color:           var(--color-text-primary);
background:      var(--color-surface-subtle);
border-radius:   var(--radius-base);
```

### Destructive

```css
background:      transparent;
color:           var(--color-error);          /* #d1322d */
border:          1.5px solid var(--color-error);
border-radius:   var(--radius-base);
padding:         10px 20px;
font-weight:     600;
transition:      background 150ms ease;

/* Hover */
background:      rgba(209, 50, 45, 0.06);
```

---

## 8. Form Input Styles

Kuvera inputs use a transparent background with a visually distinct wrapper (light-bordered box). The field group pattern: uppercase label above, input below, no floating labels.

```css
/* Label (above input) */
display:         block;
font-family:     var(--font-sans);
font-size:       var(--text-xs);             /* 10px */
font-weight:     800;
color:           var(--color-text-muted);    /* #919191 */
letter-spacing:  0.11em;
text-transform:  uppercase;
margin-bottom:   var(--space-2);             /* 8px */

/* Input wrapper (the visible bordered box) */
background:      var(--color-surface);       /* #ffffff */
border:          1px solid var(--color-border-input); /* #e0e0e0 */
border-radius:   var(--radius-base);         /* 4px */
/* The wrapper provides the visual border; input itself has no border */

/* Input element */
background:      transparent;
border:          none;
outline:         none;
padding:         14px 16px;
font-family:     var(--font-sans);
font-size:       var(--text-base);           /* 15px */
font-weight:     400;
color:           var(--color-text-primary);  /* #1a1a1a */
width:           100%;
box-sizing:      border-box;

/* Placeholder */
color:           var(--color-text-faint);    /* #96a0aa */

/* Wrapper — Focus state (apply to wrapper, not input) */
border-color:    var(--color-border-focus);  /* #00bbff */
box-shadow:      var(--shadow-focus);        /* 0 0 0 3px rgba(0,187,255,0.20) */

/* Wrapper — Error state */
border-color:    var(--color-error);         /* #d1322d */
box-shadow:      0 0 0 3px rgba(209, 50, 45, 0.12);
```

### Task Input (hero text box on dashboard and landing)

Same pattern as above, but larger:

```css
padding:         16px 20px;
font-size:       var(--text-md);             /* 16px */
border-radius:   var(--radius-base);
/* Optionally slightly taller */
```

### Dropdown / Select

```css
background:      var(--color-surface);
border:          1px solid var(--color-border); /* #e8e8e8 */
border-radius:   var(--radius-base);          /* 4px */
padding:         10px 40px 10px 16px;         /* right padding for arrow icon */
font-size:       var(--text-base);
color:           var(--color-text-secondary);
appearance:      none;
```

---

## 9. Card / Surface Styles

Kuvera's surfaces are largely flat (white on white), differentiated by a thin border, not shadow.

### Standard Card

```css
background:      var(--color-surface);       /* #ffffff */
border:          1px solid var(--color-border); /* #e8e8e8 */
border-radius:   var(--radius-base);         /* 4px */
box-shadow:      var(--shadow-sm);
padding:         var(--space-6);             /* 24px */
```

### Data Row Card (task list container)

```css
background:      var(--color-surface);
border:          1px solid var(--color-border);
border-radius:   var(--radius-base);
box-shadow:      none;
overflow:        hidden;
/* Individual rows separated by bottom border, not card border */
```

### Muted Card (completed tasks section)

```css
background:      var(--color-surface-muted); /* #fafafa */
border:          1px solid var(--color-border);
border-radius:   var(--radius-base);
box-shadow:      none;
```

### Confirmation Card (5-second countdown)

```css
background:      var(--color-surface);
border:          1.5px solid var(--color-accent); /* #00bbff */
border-radius:   var(--radius-base);
box-shadow:      var(--shadow-md);
padding:         var(--space-5) var(--space-6);  /* 20px 24px */
```

### Dark Hero / Footer Panel

```css
background:      var(--color-ink-dark);      /* #0a1e37 */
border-radius:   var(--radius-md) var(--radius-md) 0 0; /* rounded top corners */
color:           var(--color-text-inverse);
padding:         var(--space-12) var(--space-16); /* 48px 64px */
```

---

## 10. Navigation Bar

```css
/* Nav container */
background:      var(--color-surface);       /* #ffffff */
border-bottom:   1px solid var(--color-border); /* #e8e8e8 */
height:          60px;                       /* login/simple pages */
/* On content-rich pages with search: 88px */
padding:         0 var(--space-10);          /* 0 40px */
display:         flex;
align-items:     center;
justify-content: space-between;

/* Logo mark */
font-family:     var(--font-sans);
font-weight:     700;
font-size:       14px;
letter-spacing:  0.08em;
text-transform:  uppercase;
color:           #000000;

/* Nav link */
font-size:       var(--text-base);           /* 15px */
font-weight:     400;
color:           var(--color-text-secondary); /* #666666 */

/* Nav link — hover */
color:           var(--color-text-primary);

/* Nav link — active */
color:           var(--color-accent);        /* #00bbff */
```

---

## 11. Tab Bar (horizontal filter tabs)

Observed on the explore page ("All funds", "Insta redeem", "Save taxes", etc.).

```css
/* Tab container */
display:         flex;
gap:             0;
border-bottom:   1px solid var(--color-border);
margin-bottom:   var(--space-6);

/* Tab item */
font-family:     var(--font-sans);
font-size:       var(--text-base);           /* 15px */
font-weight:     400;
color:           var(--color-text-secondary);
padding:         var(--space-3) var(--space-5); /* 12px 20px */
border-bottom:   2px solid transparent;
cursor:          pointer;
transition:      color 150ms ease, border-color 150ms ease;

/* Tab item — active */
color:           var(--color-accent);        /* #00bbff */
font-weight:     600;
border-bottom-color: var(--color-accent);   /* #00bbff underline */

/* Tab item — hover (inactive) */
color:           var(--color-text-primary);
```

---

## 12. Task Row Styles

```css
/* Base task row */
display:         flex;
align-items:     center;
gap:             var(--space-3);             /* 12px */
padding:         var(--space-4) var(--space-5); /* 16px 20px */
border-bottom:   1px solid var(--color-border); /* #e8e8e8 */
background:      var(--color-surface);
transition:      background 120ms ease;

/* Last row — no bottom border */
border-bottom:   none;

/* Hover state */
background:      var(--color-surface-subtle); /* #fafbfc */

/* Completed task row */
opacity:         0.5;
color:           var(--color-text-faint);
/* Task title gets line-through */
text-decoration: line-through;
```

### Due Date Column (right side of task row, mirroring Kuvera's data columns)

Aligned right, small text, consistent spacing with other metadata.

```css
font-size:       var(--text-sm);            /* 14px */
color:           var(--color-text-faint);
white-space:     nowrap;
```

---

## 13. Badge Styles — Due Date States

All badges: `--font-sans`, `--text-xs` (10px), weight 700, uppercase, letter-spacing 0.08em, `--radius-base` (4px), padding `2px 8px`.

| State | Background | Text Colour | Hex Text | Label example |
|---|---|---|---|---|
| Overdue | `rgba(209, 50, 45, 0.1)` | `--color-error` | `#d1322d` | `OVERDUE` |
| Due today | `rgba(192, 123, 42, 0.1)` | `#c07b2a` | `#c07b2a` | `TODAY · 10 PM` |
| Due future | `rgba(0, 187, 255, 0.1)` | `--color-accent` | `#00bbff` | `APR 28` |
| No date | — | — | — | (no badge shown) |

```css
/* Badge base */
display:         inline-flex;
align-items:     center;
padding:         2px 8px;
border-radius:   var(--radius-base);        /* 4px */
font-family:     var(--font-sans);
font-size:       var(--text-xs);            /* 10px */
font-weight:     700;
text-transform:  uppercase;
letter-spacing:  0.08em;
white-space:     nowrap;
```

---

## 14. Checkbox Style (Task Completion)

Kuvera uses custom interactive elements with 4px radius. The checkbox mirrors this.

```css
/* Unchecked */
appearance:      none;
width:           18px;
height:          18px;
border:          2px solid var(--color-border-input); /* #e0e0e0 */
border-radius:   var(--radius-base);        /* 4px */
background:      var(--color-surface);
cursor:          pointer;
flex-shrink:     0;
transition:      border-color 150ms ease, background 150ms ease;

/* Hover (unchecked) */
border-color:    var(--color-accent);       /* #00bbff */

/* Checked */
background:      var(--color-success);      /* #12a672 */
border-color:    var(--color-success);
/* Render white checkmark via SVG background-image or ::after pseudo */

/* Checked ::after (checkmark) */
content:         '';
display:         block;
width:           5px;
height:          9px;
border:          2px solid #ffffff;
border-top:      none;
border-left:     none;
transform:       rotate(45deg) translate(1px, -1px);
```

Clicking triggers a brief scale pulse (`transform: scale(1.15)` → `scale(1)`, 180ms ease-out).

---

## 15. Toggle Switch Style (Notifications)

Observed directly on the Kuvera explore page (Growth/Dividend toggle). Accent cyan when ON.

```css
/* Track (the pill container) */
position:        relative;
display:         inline-block;
width:           40px;
height:          22px;
border-radius:   var(--radius-full);        /* 9999px */
background:      var(--color-border);       /* #e8e8e8 — off state */
cursor:          pointer;
transition:      background 200ms ease;

/* Track — ON state */
background:      var(--color-accent);       /* #00bbff */

/* Thumb (the sliding circle) */
position:        absolute;
top:             3px;
left:            3px;
width:           16px;
height:          16px;
border-radius:   var(--radius-full);
background:      #ffffff;
box-shadow:      0 1px 3px rgba(0, 0, 0, 0.2);
transition:      transform 200ms ease;

/* Thumb — ON state */
transform:       translateX(18px);
```

---

## 16. Progress Bar (5-second Countdown)

Used inside the confirmation card. Mirrors Kuvera's accent colour.

```css
/* Track */
width:           100%;
height:          3px;
border-radius:   var(--radius-full);
background:      var(--color-border);       /* #e8e8e8 */
overflow:        hidden;
margin-top:      var(--space-4);            /* 16px */
margin-bottom:   var(--space-4);

/* Fill — shrinks from 100% → 0% over 5 seconds */
height:          100%;
border-radius:   var(--radius-full);
background:      var(--color-accent);       /* #00bbff */
animation:       countdown 5s linear forwards;

@keyframes countdown {
  from { width: 100%; }
  to   { width: 0%; }
}
```

Alongside the bar, show a small muted countdown label:

```css
/* Countdown label */
font-size:       var(--text-xs);            /* 10px */
font-weight:     700;
letter-spacing:  0.08em;
text-transform:  uppercase;
color:           var(--color-text-muted);   /* #919191 */
/* e.g. "SAVING IN 3S..." */
```

---

## 17. Stats Bar (Admin page)

Mimics Kuvera's data row/column pattern — a horizontal strip of key figures.

```css
/* Stats bar container */
display:         flex;
gap:             0;
background:      var(--color-surface);
border:          1px solid var(--color-border);
border-radius:   var(--radius-base);
overflow:        hidden;
margin-bottom:   var(--space-8);

/* Individual stat cell */
flex:            1;
padding:         var(--space-5) var(--space-6);  /* 20px 24px */
border-right:    1px solid var(--color-border);
/* Last cell: no border-right */

/* Stat label */
font-size:       var(--text-xs);            /* 10px */
font-weight:     800;
text-transform:  uppercase;
letter-spacing:  0.11em;
color:           var(--color-text-muted);   /* #919191 */
margin-bottom:   var(--space-2);

/* Stat value */
font-size:       var(--text-lg);            /* 18px */
font-weight:     600;
color:           var(--color-text-primary); /* #1a1a1a */
```

---

## 18. Data Table (Admin users table)

Mirrors Kuvera's fund list rows — clean, no zebra stripes, border-separated rows.

```css
/* Table container */
background:      var(--color-surface);
border:          1px solid var(--color-border);
border-radius:   var(--radius-base);
overflow:        hidden;

/* Table header row */
background:      var(--color-surface-subtle); /* #fafbfc */
border-bottom:   1px solid var(--color-border);
padding:         var(--space-3) var(--space-5);
font-size:       var(--text-xs);
font-weight:     800;
text-transform:  uppercase;
letter-spacing:  0.11em;
color:           var(--color-text-muted);   /* #919191 */

/* Table data row */
padding:         var(--space-4) var(--space-5);  /* 16px 20px */
border-bottom:   1px solid var(--color-border);
font-size:       var(--text-base);
color:           var(--color-text-secondary);
transition:      background 120ms ease;

/* Row hover */
background:      var(--color-surface-subtle);

/* Link cell (user email / task title) */
color:           var(--color-accent);       /* #00bbff */
font-weight:     500;
text-decoration: none;

/* Link cell hover */
text-decoration: underline;
```

---

## 19. Animation & Transition Guidance

| Interaction | Duration | Easing | Notes |
|---|---|---|---|
| Button hover colour | 150ms | `ease` | Colour and border-color only |
| Button active press | 100ms | `ease` | `translateY(1px)` |
| Input focus ring | 150ms | `ease` | Border-color + box-shadow |
| Task row hover | 120ms | `ease` | Background tint only |
| Tab switch | 150ms | `ease` | Underline colour + text colour |
| Checkbox tick animation | 180ms | `ease-out` | Scale pulse 1.0 → 1.15 → 1.0 |
| Task → completed transition | 300ms | `ease-in-out` | Opacity fade + text-decoration |
| Confirmation card appear | 200ms | `ease-out` | `translateY(8px) → 0` + `opacity 0 → 1` |
| Confirmation card dismiss | 150ms | `ease-in` | `opacity 1 → 0` |
| Toggle switch thumb | 200ms | `ease` | `translateX` + background colour |
| Countdown bar | 5000ms | `linear` | Width 100% → 0% |
| New task appear in list | 250ms | `ease-out` | `translateY(-8px) → 0` + `opacity 0 → 1` |
| Admin row expand (task list) | 200ms | `ease-out` | Height expand |

**General rules:**
- Never animate layout shifts that move sibling content unexpectedly.
- Use `opacity` + `transform` (GPU-composited) for all transitions; never animate `height` or `top/left` unless using collapse patterns.
- Kuvera has no bouncy or spring animations — keep easing to standard `ease`, `ease-in`, `ease-out`, `linear`. No `cubic-bezier` spring curves.

---

## 20. Screen-by-Screen Application Notes

### Landing Page

- Pure white `--color-bg` background.
- Centred layout, max-width 480px, vertically centred on viewport.
- H1 in `--font-display` (Adelphe), `--text-2xl` (40px), weight 400, letter-spacing -2.22px.
- Subtext in `--font-sans`, `--text-sm` (14px), `--color-text-secondary` (#666666).
- Single full-width "Add a task" button in **accent CTA style** (`--color-accent` #00bbff).
- No nav bar, or minimal nav bar (logo only, 60px tall, 1px bottom border).

### Guest Task Entry Form (pre-signup)

- Surface card with `--shadow-md`, centred, max-width 520px.
- `--radius-base` (4px) border radius.
- Hero task input: `padding: 16px 20px`, larger font (`--text-md`), full width.
- Label above in uppercase muted style.
- Cloudflare Turnstile widget: centre-aligned below input, above submit.
- Submit button: full-width accent CTA style.
- Small ghost link below: "Already have an account? Log in"

### Signup / Login Forms

- Left panel: `--font-display` H1 ("Log in" / "Sign up"), subtitle in body sans.
- Right panel: form fields stacked vertically, label → input → label → input → button.
- Labels: uppercase, 10px, weight 800, `#919191`, letter-spacing 0.11em.
- Inputs: transparent bg inside 1px-bordered wrapper, padding 14px 16px.
- Primary button: black (`#111111`), white uppercase text, 2px border, 2px radius.
- Secondary option: "Sign in with Google" as ghost/text button with Google icon.
- Forgot Password: right-aligned, `--text-sm`, `--color-text-secondary`, underlined link.
- Footer section (below fold): dark panel `#0a1e37` with "Create Account" in Adelphe, muted body copy, and a CTA card.

### User Dashboard

- Max-width 680px, centred, `--color-bg` (#ffffff) background.
- Top: hero task input full-width, label "ADD A TASK" in uppercase muted style.
- Below input: notification toggle — small label "Email reminders", toggle on the right.
- Section header "YOUR TASKS" — `--text-xs`, 800 weight, uppercase, `#919191`, letter-spacing 0.11em, margin-bottom 8px.
- Task list inside a data-row card (bordered, no shadow).
- Each task row: checkbox | task title | spacer | due-date badge | edit icon.
- Below active tasks: section header "COMPLETED (N)" with collapse arrow; muted background section.
- Completed tasks: `opacity: 0.5`, line-through text, same row layout.

### Inline Confirmation Card

- Appears below the task input, sliding up with 200ms ease-out.
- Blue-bordered card (`1.5px solid #00bbff`), `--shadow-md`.
- Inside: task summary text, `--text-base`, `--color-text-secondary`.
- 3px progress bar (accent cyan) underneath the summary.
- Countdown label "SAVING IN 3S..." in uppercase muted 10px.
- Two buttons side by side: "Save now" (accent CTA) and "Cancel" (ghost destructive).

### Inline Task Edit State

- Task row expands, title becomes an unstyled `contenteditable` or `<input>` matching the surrounding text style (same font, size, colour, no visible border at first).
- On focus: border appears (1px `#00bbff`), focus ring `box-shadow: 0 0 0 3px rgba(0,187,255,0.20)`.
- Optional date/time picker inline: styled as a dropdown with `--radius-base`, border `#e8e8e8`.
- Save on `Enter` or blur; Cancel on `Escape`.

### Admin Page

- Same nav as main app.
- Stats bar at top: 4 cells (Total Users, Total Tasks, Active Today, Completion Rate).
- Users table below: email | total tasks | completed | join date | expand arrow.
- Expandable row: shows per-user task list in a nested indented panel (same row styles, `padding-left: 40px`).
- Table header row: `--color-surface-subtle` background, uppercase 10px 800-weight labels.
- Pagination (if needed): ghost style buttons, accent for active page number.

---

## 21. CSS Custom Properties — Full Reference

```css
:root {
  /* ── Brand & Accent ── */
  --color-accent:           #00bbff;   /* rgb(0, 187, 255)    — cyan: links, active, toggles, CTAs */
  --color-accent-hover:     #009fd9;   /* darkened accent for hover */
  --color-accent-tint:      #ecf3fc;   /* rgb(236, 243, 252)  — subtle accent bg */

  /* ── Ink Scale ── */
  --color-ink:              #111111;   /* rgb(17, 17, 17)     — primary button bg, near-black */
  --color-ink-dark:         #0a1e37;   /* rgb(10, 30, 55)     — footer, dark sections */
  --color-ink-mid:          #2b3d51;   /* rgb(43, 61, 81)     — dark panel, secondary heading on dark */
  --color-ink-light:        #3f5165;   /* rgb(63, 81, 101)    — secondary text in dark contexts */

  /* ── Backgrounds & Surfaces ── */
  --color-bg:               #ffffff;   /* rgb(255, 255, 255)  — page background */
  --color-surface:          #ffffff;   /* rgb(255, 255, 255)  — cards, modals, inputs */
  --color-surface-subtle:   #fafbfc;   /* rgb(250, 251, 252)  — row hover tint, subtle bg */
  --color-surface-muted:    #fafafa;   /* rgb(250, 250, 250)  — completed section, disabled */

  /* ── Text ── */
  --color-text-primary:     #1a1a1a;   /* rgb(26, 26, 26)     — input text, high-contrast body */
  --color-text-secondary:   #666666;   /* rgb(102, 102, 102)  — default body copy */
  --color-text-muted:       #919191;   /* rgb(145, 145, 145)  — labels, form field labels */
  --color-text-faint:       #96a0aa;   /* rgb(150, 160, 170)  — timestamps, placeholders */
  --color-text-dark-muted:  #888e94;   /* rgb(136, 142, 148)  — secondary text on dark bg */
  --color-text-inverse:     #ffffff;   /* on dark / accent backgrounds */

  /* ── Semantic ── */
  --color-success:          #12a672;   /* rgb(18, 166, 114)   — positive, completed, gain */
  --color-error:            #d1322d;   /* rgb(209, 50, 45)    — negative, overdue, error */
  --color-warning:          #c07b2a;   /* amber — due today */

  /* ── Borders ── */
  --color-border:           #e8e8e8;   /* rgb(232, 232, 232)  — nav divider, card borders */
  --color-border-input:     #e0e0e0;   /* input wrapper border at rest */
  --color-border-focus:     #00bbff;   /* input wrapper border on focus */

  /* ── Typography ── */
  --font-display:           'Adelphe', 'Playfair Display', Georgia, serif;
  --font-sans:              'Poppins', 'Rubik', -apple-system, BlinkMacSystemFont, sans-serif;

  --text-xs:                0.625rem;   /* 10px  — labels, badges */
  --text-sm:                0.875rem;   /* 14px  — subtitles, metadata */
  --text-base:              0.9375rem;  /* 15px  — body, task titles, inputs */
  --text-md:                1rem;       /* 16px  — nav items, sub-headings */
  --text-lg:                1.125rem;   /* 18px  — card headings */
  --text-xl:                1.5rem;     /* 24px  — display sub-headings */
  --text-2xl:               2.5rem;     /* 40px  — H1 display (Adelphe) */

  /* ── Spacing (4px base) ── */
  --space-1:                0.25rem;    /*  4px */
  --space-2:                0.5rem;     /*  8px */
  --space-3:                0.75rem;    /* 12px */
  --space-4:                1rem;       /* 16px */
  --space-5:                1.25rem;    /* 20px */
  --space-6:                1.5rem;     /* 24px */
  --space-8:                2rem;       /* 32px */
  --space-10:               2.5rem;     /* 40px */
  --space-12:               3rem;       /* 48px */
  --space-16:               4rem;       /* 64px */

  /* ── Border Radius ── */
  --radius-none:            0px;
  --radius-sm:              2px;        /* primary buttons (observed: 2.649px) */
  --radius-base:            4px;        /* standard: inputs, cards, badges, UI */
  --radius-md:              8px;        /* modals, confirmation cards */
  --radius-lg:              10px;       /* download card, large surfaces */
  --radius-full:            9999px;     /* toggle switch only */

  /* ── Shadows ── */
  --shadow-none:            none;
  --shadow-sm:              0 1px 3px rgba(0, 0, 0, 0.06);
  --shadow-md:              0 2px 8px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04);
  --shadow-lg:              0 5px 30px rgba(0, 0, 0, 0.15), 0 5px 4px rgba(0, 0, 0, 0.26);
  --shadow-focus:           0 0 0 3px rgba(0, 187, 255, 0.20);
}
```
