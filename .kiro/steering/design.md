
# Rescue Memories — Design Steering

## 1. Design Vision

Rescue Memories must feel like entering a peaceful,
personal sanctuary dedicated to preserving memories.

The interface must communicate love, remembrance,
warmth, dignity, discovery, and timelessness.

It must not look like a generic SaaS dashboard,
administrative panel, social network, or AI chatbot.

The experience should feel emotionally meaningful
without becoming overly dramatic or visually overwhelming.

## 2. Creative Direction

The visual identity combines:

- Digital memorial sanctuary
- Museum-like archival storytelling
- Traditional ofrenda inspiration
- Contemporary editorial design
- Cinematic candlelight
- Personal family photography
- Subtle botanical elements

The interface should balance modern technology
with timeless memory preservation.

Use cultural inspiration respectfully.
Avoid stereotypes, excessive decoration,
or caricatured representations of traditions.

## 3. Color Palette

### Primary Background
Midnight Indigo: #101728

### Secondary Background
Deep Navy: #182338

### Surface
Muted Blue: #202B40

### Primary Accent
Candle Gold: #B98A45

### Secondary Accent
Marigold Orange: #D77C43

### Warm Light
Soft Amber: #E8B96E

### Archival Paper
Memory Paper: #E9DFCE

### Primary Text on Dark Backgrounds
Warm Ivory: #F5F0E7

### Secondary Text
Muted Silver: #B5BDCC

### Borders
Subtle Indigo Gray: #354056

Use colors intentionally.

Gold represents remembrance, recovered memories,
and confirmed family stories.

Marigold represents warmth, life, and cultural roots.

Do not use bright saturated colors as primary UI colors.

Avoid excessive gradients.

## 4. Typography

Use an elegant editorial serif font for:

- Memorial names
- Emotional headlines
- Memory titles
- Important storytelling moments

Use a clean modern sans-serif font for:

- Navigation
- Buttons
- Forms
- Metadata
- Labels
- Body text

Typography must be readable and accessible.

Avoid excessive font sizes, unnecessary uppercase text,
and decorative fonts that reduce readability.

Typography should feel timeless, editorial, and human.

## 5. Main Application Experience

The altar is the primary application experience.

The altar must be the visual center of the product.

It should display memorial niches as meaningful
visual spaces rather than ordinary dashboard cards.

Prioritize:

- Portrait photographs
- Memorial names
- Candlelight
- Memory indicators
- Personal stories
- Subtle botanical details

The altar must feel personal and calm.

Avoid dashboard grids filled with statistics,
charts, and generic metric cards.

## 6. Memorial Niche Design

Each memorial niche represents a loved one.

The niche should contain:

- Portrait photograph
- Name
- Dates when available
- Candle state
- Memory count when useful
- A clear way to enter the memorial

The design should feel like a framed remembrance
within a digital sanctuary.

Portraits must remain the focal point.

Do not overload memorial niches with metadata.

## 7. Candle System

Candles are meaningful visual elements
connected to actual application states.

### Unlit

No recovered memory has been processed.

Visual:
- No flame
- Subtle candle presence
- Calm and understated appearance

### Pale Flame

AI-generated memory content is awaiting review.

Visual:
- Soft pale flame
- Subtle illumination
- No indication of final confirmation

### Golden Flame

Memory content has been reviewed
and confirmed by the family.

Visual:
- Warm golden flame
- Gentle ambient glow
- Clear distinction from the pale flame

Candle transitions must be visually meaningful
and connected to actual application state.

Do not use candle effects excessively.

Avoid distracting flicker or continuous animations.

## 8. Memory Recovery Experience

Memory recovery is one of the most important
emotional moments in the application.

When a faded or unrecovered memory is processed,
the interface may gradually reveal its content.

Use subtle transitions involving:

- Warm light
- Photograph clarity
- Color restoration effects
- Soft fade transitions
- Candle illumination

The recovery experience must not feel like a game,
a reward animation, or a flashy AI processing screen.

Avoid excessive particles, fireworks,
confetti, or dramatic visual effects.

## 9. Memory Cards and Stories

Memory content should feel like archival material
carefully preserved by a family.

Use:

- Editorial layouts
- Photograph-led storytelling
- Subtle paper surfaces
- Warm metadata
- Clear content provenance
- Generous spacing

Distinguish clearly between:

- AI-generated content
- Family-provided information
- Family-edited content
- Family-confirmed memories

Never visually imply that AI-generated content
is confirmed historical fact.

## 10. AI Provenance UI

AI-generated content must have a clear,
understandable visual label.

Family-confirmed content must have a separate label.

Family-edited content must remain distinguishable
from the original AI suggestion.

Labels should be subtle but always readable.

Do not hide provenance in tooltips alone.

## 11. AI Processing States

Processing interfaces must be calm and informative.

Use understandable states:

- Uploading
- Waiting for recovery
- Recovering memory
- Memory recovered
- Awaiting family review
- Confirmed
- Failed

Explain what the application is doing.

Do not use fake progress percentages.

Do not imply an AI process has completed
before it actually finishes.

If processing fails, provide a clear,
respectful error and recovery action.

## 12. Forms and Interactions

Forms must be simple, intuitive,
and visually consistent.

Avoid unnecessarily long forms.

Prefer progressive disclosure.

Use clear labels and validation messages.

Buttons must have explicit actions.

Dangerous actions such as deleting an altar
must require confirmation.

Do not create ambiguous controls.

## 13. Motion and Animation

Motion should communicate meaning.

Use:

- Gentle fades
- Soft transitions
- Subtle candlelight
- Smooth modal transitions
- Carefully controlled image recovery transitions

Avoid:

- Excessive parallax
- Rapid animations
- Continuous distracting movement
- Unnecessary bounce effects
- Overly animated backgrounds

Respect prefers-reduced-motion.

Every animation must serve a meaningful
interaction or storytelling moment.

## 14. Responsive Design

Mobile-first design is mandatory.

The application must work on:

- Mobile phones
- Tablets
- Desktop screens

Memorials and photographs must adapt naturally
to available space.

Memory upload and review must be comfortable
on mobile devices.

Avoid horizontal scrolling.

Do not simply shrink desktop layouts.

## 15. Accessibility

Follow accessible design principles.

- Semantic HTML
- Keyboard navigation
- Visible focus indicators
- Accessible contrast
- Descriptive labels
- Appropriate alt text
- Accessible dialogs
- Screen reader compatibility
- Reduced motion support

Do not use color alone to communicate memory states.

## 16. Photography and Media

Photography is the emotional center of the experience.

Prioritize large, meaningful photographs.

Use image cropping carefully.

Do not distort photographs.

Preserve the original uploaded photograph.

Never replace original media with AI-generated
or enhanced media.

Use realistic placeholder photographs during development.

Avoid repetitive stock imagery.

## 17. Navigation

Navigation must be simple and unobtrusive.

The user should always understand:

- Where they are
- Which altar they are viewing
- Which memorial they are viewing
- How to return
- How to add a memory

Avoid excessive navigation items.

Prioritize the altar and memory experience.

## 18. Empty States

Empty states must be emotionally appropriate
and guide the user toward the first meaningful action.

Do not use generic messages such as:

"No data available."

Prefer warm, contextual language.

Example:

"Every story begins with a memory.
Preserve the first one today."

Empty states should include an obvious
and meaningful next action.

## 19. Error States

Error messages must be human-readable.

Avoid exposing:

- Stack traces
- Internal errors
- Database messages
- Infrastructure details

Errors must provide a clear next step.

The tone must remain respectful and calm.

## 20. Design Quality Standards

Every screen must:

- Have a clear visual hierarchy
- Use consistent spacing
- Use consistent typography
- Use the defined color palette
- Be responsive
- Be accessible
- Avoid unnecessary visual clutter
- Support the emotional purpose of the product

Do not introduce arbitrary visual styles
for individual features.

All new components must follow the established
design system.

## 21. Design Review

Before considering a UI task complete, evaluate:

1. Does the screen feel like Rescue Memories?
2. Does it avoid generic SaaS dashboard patterns?
3. Is the primary action obvious?
4. Is the interface emotionally appropriate?
5. Is the content readable?
6. Is it responsive?
7. Is it accessible?
8. Does it preserve information provenance?
9. Are animations meaningful and restrained?
10. Does it look production-quality?

If any critical criterion fails,
refine the design before considering the task complete.
