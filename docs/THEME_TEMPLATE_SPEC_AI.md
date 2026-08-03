# THEME TEMPLATE SPEC (AI-READY) — FLING / PG77 Member Web

> COPY-PASTE THIS WHOLE FILE INTO ANY AI (ChatGPT / Claude / Gemini / etc.)
> to generate a complete, consistent color theme for the FLING/PG77 member web UI.
> The AI must output ONLY CSS variable values — never touch buttons, HTML, or JS.

---

## ROLE / TASK

You are a senior UI theming engineer. Produce ONE cohesive color theme (a "skin")
for a Thai online-gaming member web app. The theme must apply consistently across
EVERY page and modal (home lobby, login/register, deposit/withdraw, wheel, shop,
promotions, profile, toasts, forms). No page may clash (e.g. a red page must not
open a green menu). Output must be pure CSS custom-property (variable) values that
slot into the existing stylesheet. Do NOT invent new class names, do NOT change
markup, do NOT add JavaScript.

---

## CRITICAL CONSTRAINTS

1. The app has TWO theming layers that MUST share the same visual tone:
   - LAYER A (`--color-*`): global theme — login, register, modals, forms, toasts.
   - LAYER B (`--v2-*`): home/lobby theme — game cards, quick-menu, hero banner, rails.
   You MUST fill BOTH layers with harmonious values from the same palette.
2. Backgrounds are dark by default. If you choose a light theme, ensure text
   contrast flips accordingly (WCAG AA: body text contrast >= 4.5:1).
3. Accent colors appear as solid fills AND gradients. Provide a primary accent
   and a secondary accent that pair well (e.g. crimson + gold, teal + lime).
4. Keep semantic colors readable: success=green-ish, warning=amber, error=red,
   info=blue — you may tint them slightly toward the theme but keep them legible.
5. Output values only (hex or rgba). No prose inside the CSS blocks.

---

## REQUIRED OUTPUT FORMAT

Return EXACTLY these two CSS blocks, filled in, plus a one-line theme name:

```css
/* THEME NAME: <your theme name> */

/* ---------- LAYER A: global theme (:root) ---------- */
:root {
  --color-primary:      #______;  /* main brand / primary button */
  --color-primary-dark: #______;  /* primary hover/pressed (darker) */
  --color-secondary:    #______;  /* secondary accent */
  --color-bg:           #______;  /* page background */
  --color-bg-soft:      #______;  /* soft background layer */
  --color-card:         #______;  /* card / panel surface (rgba ok) */
  --color-text:         #______;  /* primary text (contrast vs bg & card) */
  --color-muted:        #______;  /* muted/secondary text */
  --color-border:       rgba(_,_,_,0.__); /* hairline borders */
  --color-success:      #______;
  --color-warning:      #______;
  --color-error:        #______;
  --color-info:         #______;
}

/* ---------- LAYER B: home/lobby theme (.home-v2-shell + body.home-v2-active) ---------- */
.home-v2-shell, body.home-v2-active {
  --v2-bg:        #______;  /* lobby page background (usually darkest) */
  --v2-surface:   #______;  /* card surface */
  --v2-surface-2: #______;  /* raised surface */
  --v2-lime:      #______;  /* PRIMARY ACCENT (name is legacy; use theme accent) */
  --v2-lime-soft: rgba(_,_,_,0.14);  /* accent @ 14% for soft fills */
  --v2-gold:      #______;  /* SECONDARY ACCENT */
  --v2-gold-soft: rgba(_,_,_,0.16);
  --v2-text:      #______;  /* primary text on lobby */
  --v2-muted:     #______;  /* muted text on lobby */
  --v2-danger:    #______;
  --v2-line:      rgba(_,_,_,0.16);      /* divider tinted with accent */
  --v2-card-line: rgba(168,186,199,0.14);/* neutral card border (can keep) */
}
```

Also output a short "HARDCODE OVERRIDES" note (optional): list the 2 accent hex
values you chose so a developer can find-and-replace legacy hardcoded accents
(`#a7d93b` lime, `#d8a63a` gold) with the new theme accents.

---

## CURRENT (DEFAULT) VALUES — for reference / harmony baseline

LAYER A defaults:
- primary #e0a116, primary-dark #b47a00, secondary #4f6d5a
- bg #121110, bg-soft #1a1917, card rgba(255,250,240,.96)
- text #1d1914, muted #6d6559, border rgba(203,171,105,.22)
- success #1f9d63, warning #c88816, error #c94c46, info #3a7ea0

LAYER B defaults:
- v2-bg #06111c, v2-surface #0a2231, v2-surface-2 #10364a
- v2-lime #a7d93b (accent), v2-gold #d8a63a (secondary)
- v2-text #ffffff, v2-muted #a8bac7, v2-danger #ff4d6d

---

## THEME BRIEF (fill this in before sending to the AI)

- Desired mood / vibe: __________ (e.g. "luxury red & gold", "cyber neon purple",
  "clean minimal blue", "emerald casino")
- Primary color (if you have one): __________
- Light or dark base: __________ (default: dark)
- Must-keep colors (if any): __________

---

## ACCEPTANCE CRITERIA (the AI's output must satisfy)

- [ ] Both LAYER A and LAYER B are fully filled (no blanks).
- [ ] LAYER A and LAYER B share the same tone (accent hues match).
- [ ] Text (`--color-text`, `--v2-text`) is readable on its background/surface.
- [ ] `-soft` and `-line` rgba values use the SAME rgb as their accent.
- [ ] Semantic colors (success/warning/error/info) remain distinguishable.
- [ ] Output is pure CSS values — no markup, no JS, no new selectors.
