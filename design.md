# DTH Tamizhan design system

## Customer design direction

Updated 24 December 2026. Use this direction for the customer homepage, recharge entry points, new connection pricing, and support tickets. It takes precedence over the historical notes below where they differ.

- Keep the maroon and cream branding and give English and Tamil equal access. Use familiar icons with text labels. On the mobile homepage, use 20–22 px service icons, 16 px action labels, and touch targets of at least 44 px.
- Give each screen a clear first action. Put primary actions in view without requiring customers to expand cards. Use spacing and aligned rows to establish hierarchy. Leave empty space when there is nothing useful to show.
- Give guests three direct actions when recharge is available: Recharge DTH, Get a new connection, and Get Help. Follow the heading “How can we help you today?” with these actions. Skip promotional banners.
- Lead the signed-in homepage with the saved connection, masked customer ID, Recharge now, and Recharge another connection. Show the current pack and validity only when the available records reliably establish them. Show a separate last-recharge card when there is a completed recharge to reference, with the provider, masked ID, amount, date, and a Recharge again action.
- Use the shortcuts New Connection, View Packs, My Bookings, and Get Help. Keep the தமிழ் | EN switch in the mobile header and use Account in the bottom navigation for account access.
- Show up to three recent activities linked to the relevant booking, transaction history, or support ticket. Use concrete descriptions grounded in recorded events, such as “Installation awaiting confirmation”, “Recharge successful · ₹250”, and “Support team replied”. Place Call Us and WhatsApp below the activity area.
- Keep Home, Recharge, History, and Account pinned to the bottom of mobile customer pages. Home opens the dashboard, Recharge starts a fresh recharge, History opens transactions, and Account opens service management. Hide the standard footer on the homepage and across mobile pages. Float WhatsApp above the tabs on Home and Account only, and hide the button while a form field has focus.
- Keep saved-connection Quick Recharge predictable. Default to one-month HD when available and offer a blank amount field when it is unavailable. Keep payment confirmation explicit.
- On new connection screens, show the total price alongside the included validity and equipment. Omit monthly equivalents derived from a total that includes hardware or installation.
- Lead support tickets with the complaint. Show provider and a linked recharge amount when available, then the date, status, and a secondary ticket number. Make View updates open the conversation and reply form first. Group the address and reference information under Ticket details and omit any description that repeats the title.

## Historical design notes

Hallmark full app redesign, 10 November 2026. Adapted from Dose (deal 3/3); operator identities and bilingual project fonts take precedence over the reference palette/type.

- Audience: customers recharging and managing DTH boxes; staff maintaining subscribers, queues and plans.
- User-requested colorful restyle: pale blue canvas with crimson, teal, golden yellow and lilac solid surfaces. Keep the working layout and explicit card/month selection states. No decorative motion or oversized marketing hero.
- Preserve operator names, supplied logo assets, all routes, fields, ids, handlers and data contracts.
- Tokens live in src/tokens.css. Every color/font uses a theme token. Existing OperatorTheme properties map to shared semantic utilities. Operator colors are identifier accents, never full-page backgrounds.
- DM Sans with Noto Sans Tamil; JetBrains Mono only for IDs, dates, quantities and money. Weights 400, 500, 700. Sentence-case functional labels with normal tracking.
- Centered 1320px container including gutters. White reading surfaces against pale blue, with color in page headings, pack headers, navigation and summaries. Flat tables/definition rows inside surfaces; avoid framed panels inside framed panels.
- 12px surface radius, 8px controls. Restrained border, no broad surface shadows; elevated dialogs/popovers only. One red primary recipe, quiet secondary actions, explicit destructive styles.
- Customer top bar and horizontally scrollable mobile destinations. Eight admin destinations earn a desktop work rail; mobile uses visible scroll navigation. Active state includes semantics and shape, not color alone.
- The shared navigation header is navy on desktop and mobile, with light links, a gold active destination and gold focus rings on the dark surface. The profile control and its dropdown retain light reading surfaces.
- Recharge opens with a compact page heading, operator and subscriber controls, then pack selection and a checkout strip. No separate promotional stage.
- Plans use sidebar filters and flat plan records. Connections use readable identity and account facts. Security uses rows on desktop and plain disclosures on phones.
- Every field has a readable label; focus-visible is instant, minimum practical pointer targets 44px. Disabled/loading/error/success states use existing app logic. All motion respects reduced motion.
- A dialog has a labeled header, bounded dvh scrolling body and reachable actions. Preserve the existing accessible-modal hook.
- No invented claims, metrics, booking confirmations or testimonials. Keep existing factual copy unless a documented copy gate requires tightening.

Shared styles: src/base.css, src/workspace.css, src/admin.css, src/dialogs.css, src/colorful.css. Page-specific composition stays in the owning component. The colorful restyle supersedes the original restrained palette while retaining fonts and operator identity.

Icons: Phosphor React, duotone by default, through src/lib/icons.tsx. Icon aliases keep existing view/handler wiring stable. Tamil retains Noto Sans Tamil; IDs and amounts retain the mono face.
