# Dompetku Prompt Gallery Design

## Goal

Create a polished, responsive Bahasa Indonesia showcase page for Dompetku. It presents six finance-related prompt cards and representative output previews in a curated desk-inspired setting. The page is a visual gallery; the prompts and finance outputs are illustrative and do not connect to a financial data service.

## Current project context

The workspace is a React 19, TypeScript, Vite, Tailwind CSS v4 notes application. Its current home page is part of the notes product and the shared `AppShell`. The requested reference files `TampilanDashboard.jpg` and `UI_TampilanWebAwal` are not present in the workspace, so the user-provided written brief is the visual source of truth.

## Experience and layout

- The root page presents a Dompetku header with a compact brand mark, a light-mode control, and a logout affordance.
- A short introduction labels the screen as a prompt showcase, followed by six white rounded cards in a two-column desktop grid and a single-column mobile layout.
- Each card has a prompt number/title, a readable Indonesian prompt field, and a small output preview where specified.
- Card previews use subdued contrast and a “Pratinjau Output” label where appropriate, so they read as examples rather than live account data.
- The six examples cover global balance and budget progress, spending by category, Telegram bot connection, recent transactions with filters, budget/profile/category settings, and a floating five-item bottom navigation sample.
- The page background is light gray with subtle texture, soft natural shadows, and restrained desk motifs (coins with a D mark, notebook sketches, stylus, and a blurred plant). Use CSS/vector-friendly decorations or existing local assets; do not add a remote image dependency.
- The floating navigation sample appears as part of card six and remains inside its card; it is not a second fixed navigation system.

## Scope and behavior

- Implement this as a dedicated Dompetku showcase page at the root route, visually independent of the notes app shell. Keep the existing notes routes and their behaviors intact.
- Prompt text is displayed in editable-looking fields but does not submit or mutate financial data.
- Theme and logout affordances should use existing app capabilities only if they can be connected without changing auth/theme semantics. Otherwise they remain clearly presented controls with safe, local behavior (theme can toggle the page; logout uses the established auth action if available).
- Output visualizations, chart segments, transaction rows, bot state, and profile values are sample content and must not imply live account connectivity.
- Use the existing Inter font and Lucide icons; do not add dependencies.

## Implementation boundaries

- Add a focused page component for the gallery and a page-scoped stylesheet or equivalent Tailwind classes.
- Update route composition only as needed to place the showcase outside the shared notes shell while retaining the existing authentication/publication gate rules.
- Keep the existing HomePage implementation available for the notes product if a route remains for it; avoid unrelated app-wide redesign or data model changes.
- Use responsive CSS and accessible labels for icon controls, prompt fields, and the visual navigation sample.

## Acceptance criteria

1. Opening `/` shows the Dompetku gallery, with all six named cards and the prompt copy from the user brief.
2. At desktop widths cards form two columns; at narrow widths they stack without horizontal overflow.
3. Cards 1–4 show faded illustrative output previews, card 5 shows budget/profile/category settings, and card 6 shows the five-icon floating navigation example above its prompt.
4. The desk texture and motifs support the cards without reducing text contrast or competing with the content.
5. Existing notes routes, authentication behavior, and theme behavior continue to work as before outside the new showcase page.
6. TypeScript/Vite production build succeeds.

## Verification

After implementation, run the project build and inspect the page at desktop and mobile viewport sizes. Check text overflow, card ordering, contrast, and that existing routes still render through their current shell and guards.
