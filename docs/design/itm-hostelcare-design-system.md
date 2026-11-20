# ITM HOSTELCARE — DESIGN SYSTEM SPECIFICATION
**Institutional Brand Guidelines, Design Tokens, Component Library & UX Patterns**
*Version: 2.0.0 | Date: November 20, 2026 | Visual Reference: Official ITM UNIVERSE Wordmark*

---

## 1. Brand Identity & Visual Language

### 1.1 The ITM UNIVERSE Identity
The design system is anchored by the **ITM UNIVERSE** official institutional logo. The brand is defined by:
- A horizontal slatted **ITM** wordmark in high-energy institutional red.
- Clean **UNIVERSE** subtitle typography.
- A dominant crisp white interface canvas (`#FFFFFF`) supported by light slate backgrounds (`#F7F8FA`).
- Strategic, disciplined application of ITM Red (`#C92825`) for primary CTAs, active navigation indicators, key status tags, and metric highlights.

```
+-----------------------------------------------------------+
|  [ITM UNIVERSE LOGO]   HostelCare                         |
|  Institutional Portal · ITM University Gwalior            |
+-----------------------------------------------------------+
```

### 1.2 Institutional Color Tokens

| Token Name | Hex Code | Contrast on #FFF | Role & Usage |
| :--- | :--- | :--- | :--- |
| `--color-itm-red` | `#C92825` | 4.88:1 (WCAG AA) | Primary brand accent, primary action buttons, active navigation indicator |
| `--color-itm-red-dark` | `#A91F1D` | 6.84:1 (WCAG AAA) | Hover & pressed states for primary buttons, high-contrast headings |
| `--color-itm-red-darker` | `#8E1614` | 8.87:1 (WCAG AAA) | Dark active focus borders and deep brand headers |
| `--color-itm-red-subtle` | `#FCEDEC` | — | Tinted background for active items, subtle pills, notice headers |
| `--color-itm-red-border` | `#F5C6C5` | — | Accent borders, warning highlights, focused cards |
| `--color-bg-body` | `#F7F8FA` | — | Main application canvas background |
| `--color-bg-surface` | `#FFFFFF` | — | White card surfaces, data tables, modals, sidebars |
| `--color-bg-muted` | `#F1F3F5` | — | Table header backgrounds, input backgrounds, disabled surfaces |
| `--color-text-main` | `#202124` | 15.6:1 (WCAG AAA)| Primary typography: page headings, user names, table rows |
| `--color-text-body` | `#3C4043` | 10.4:1 (WCAG AAA)| Secondary body copy, descriptions, form input values |
| `--color-text-muted` | `#5F6368` | 5.8:1 (WCAG AA)  | Meta captions, table column headers, helper notes |
| `--color-text-light` | `#80868B` | 3.5:1 (WCAG AA+) | Input placeholders, disabled text, subtle breadcrumb delimiters |
| `--color-border` | `#E5E7EB` | — | Card, input, and modal borders |
| `--color-border-hover` | `#D1D5DB` | — | Interactive card and input hover state |

### 1.3 Semantic Status Palette

| State | Background | Text Color | Border Color | Meaning |
| :--- | :--- | :--- | :--- | :--- |
| **Success / Resolved** | `#E8F5E9` | `#166534` | `#A5D6A7` | Complaint resolved, import successful, token valid |
| **Warning / Pending** | `#FFF8E1` | `#92400E` | `#FFE082` | Complaint pending review, duplicate detected |
| **Info / In Progress** | `#E3F2FD` | `#1565C0` | `#90CAF9` | In-progress ticket, staff assigned, live probe |
| **Danger / Closed** | `#FFEBEE` | `#C62828` | `#EF9A9A` | Critical error, invalid login, account deactivated |

---

## 2. Typography Scale

The system utilizes **Inter** via Google Fonts with system fallback:

```css
--font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
```

| Token | Size | Line Height | Weight | Typical Application |
| :--- | :--- | :--- | :--- | :--- |
| `--font-xs` | `0.75rem` (12px) | 1.33 | 600 | Badges, tags, uppercase column headers, breadcrumbs |
| `--font-sm` | `0.875rem` (14px) | 1.43 | 500 / 600 | Form labels, table cells, secondary buttons, nav links |
| `--font-base` | `1.0rem` (16px) | 1.50 | 400 / 500 | Body text, input values, card descriptions |
| `--font-lg` | `1.125rem` (18px) | 1.40 | 600 / 700 | Card titles, modal headers, subsection headers |
| `--font-xl` | `1.25rem` (20px) | 1.35 | 700 | Major section titles, metric card numbers |
| `--font-2xl` | `1.5rem` (24px) | 1.30 | 700 / 800 | Page titles, portal modal headings |
| `--font-3xl` | `1.875rem` (30px) | 1.25 | 800 | Hero welcome headlines, portal entry title |

---

## 3. Spacing, Radii & Elevations

### 3.1 Spacing Tokens
- `--space-1`: `0.25rem` (4px)
- `--space-2`: `0.5rem` (8px)
- `--space-3`: `0.75rem` (12px)
- `--space-4`: `1.0rem` (16px)
- `--space-5`: `1.25rem` (20px)
- `--space-6`: `1.5rem` (24px)
- `--space-8`: `2.0rem` (32px)
- `--space-10`: `2.5rem` (40px)
- `--space-12`: `3.0rem` (48px)

### 3.2 Border Radii
- `--radius-sm`: `6px` (Buttons, small inputs, badge tags)
- `--radius-md`: `8px` (Standard form inputs, filter dropdowns, buttons)
- `--radius-lg`: `12px` (Cards, modal dialogs, data tables)
- `--radius-xl`: `16px` (Portal container cards, hero banners)
- `--radius-full`: `9999px` (Pills, circular avatars, status dots)

### 3.3 Box Shadows & Elevations
- `--shadow-xs`: `0 1px 2px rgba(0, 0, 0, 0.04)`
- `--shadow-sm`: `0 1px 3px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04)`
- `--shadow-md`: `0 4px 12px rgba(0, 0, 0, 0.07), 0 2px 4px rgba(0, 0, 0, 0.04)`
- `--shadow-lg`: `0 10px 24px rgba(0, 0, 0, 0.09), 0 4px 8px rgba(0, 0, 0, 0.04)`
- `--shadow-card-hover`: `0 8px 20px rgba(201, 40, 37, 0.08), 0 2px 6px rgba(0, 0, 0, 0.04)`

---

## 4. Reusable Component Specifications

### 4.1 Buttons
- **Primary Button (`.btn-primary`):** Solid ITM Red (`#C92825`), white text, subtle shadow. Hover transitions to `#A91F1D` with subtle lift.
- **Secondary Button (`.btn-secondary`):** White background, border `#E5E7EB`, text `#202124`. Hover: `#F1F3F5` with border `#D1D5DB`.
- **Destructive Button (`.btn-danger`):** Soft red background (`#FFEBEE`), red text (`#C62828`), red border (`#EF9A9A`).
- **Focus State:** `outline: 2px solid var(--color-itm-red); outline-offset: 2px;`

### 4.2 Form Controls
- **Inputs & Selects:** 1px solid `#E5E7EB`, border-radius `8px`, height `42px`, padding `0.5rem 0.85rem`.
- **Focus Ring:** `border-color: #C92825; box-shadow: 0 0 0 3px rgba(201, 40, 37, 0.15);`
- **Password Toggle:** Integrated suffix icon button (`👁`) that cleanly switches between `password` and `text` with accessibility labels.

### 4.3 Navigation Bar & Institutional Header
- **Logo Container:** Crisp white container maintaining the 1:1 aspect ratio of the official ITM UNIVERSE logo (height: 38px in navbar, 56px on login card).
- **Brand Subtitle:** "HostelCare | ITM University Gwalior".
- **Navigation Links:** Slate-gray by default, bold ITM Red when `.active` with a clean bottom indicator bar.
- **Header Profile Chip:** Displays student/staff/admin avatar, full name, role or username badge, and status dot.

### 4.4 Data Tables
- **Container:** Wrapped in `.table-container` with responsive `overflow-x: auto` and rounded border.
- **Header:** `#F8FAFC`, uppercase font `11px`, letter-spacing `0.05em`, color `#5F6368`.
- **Rows:** White background, border-bottom `1px solid #E5E7EB`, smooth hover `#FAFBFD`.

### 4.5 Modals
- **Backdrop:** `rgba(15, 23, 42, 0.5)` with `backdrop-filter: blur(4px)`.
- **Card:** `#FFFFFF`, radius `14px`, shadow `var(--shadow-lg)`. Smooth scale & opacity animation (200ms).
