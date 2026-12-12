# FoodComm

## Project Foundation

**Version:** 0.1
**Date:** December 2026
**Status:** Initial Concept & Product Foundation

**Tagline:** Your cravings. Your budget. Your destination.

---

# 1. Project Overview

FoodComm is a location-based food discovery platform designed to help people find restaurants and food establishments that match their food preferences, cravings, budgets, and location.

The platform aims to simplify the process of deciding where to eat by combining food discovery, budget-based filtering, restaurant exploration, and interactive mapping into one accessible experience.

FoodComm is not primarily a food delivery service. Its primary purpose is to help users discover where they can eat and guide them toward their chosen destinations.

# 2. Vision

To make food discovery accessible, convenient, and enjoyable by connecting people with food establishments around them.

FoodComm aims to help users answer three everyday questions:

- What should I eat?
- Where can I find it?
- Can I afford it?

# 3. Core Objectives

1. Provide an accessible platform for discovering nearby restaurants and food establishments.
2. Help users find food that matches their preferred budget.
3. Allow users to search for specific dishes, cuisines, and restaurants.
4. Provide an interactive map for geographical exploration.
5. Recommend restaurants based on food preferences, budget, and location.
6. Give local food establishments additional exposure and discoverability.

# 4. Core Features

## 4.1 Food Discovery

Users can discover food through two primary approaches:

**Search Discovery**

- Search for specific dishes.
- Search for cuisines and food genres.
- Search for restaurant names.
- Discover establishments serving particular foods.

**Category Browsing**

- Filipino
- Japanese
- Korean
- Chinese
- Italian
- American
- Other international cuisines
- Desserts and beverages

Categories should remain expandable as the platform grows.

## 4.2 Craving Discovery

The platform should provide an experience centered around the question:

"What are you craving today?"

Users can specify the food they want and receive restaurant recommendations based on their preferences, budget, and location.

## 4.3 Explore Mode

Users should not be required to specify a craving before using FoodComm.

Explore Mode allows users to skip the craving discovery process and access the interactive restaurant map directly.

From there, users can:

- Explore nearby food establishments.
- Browse restaurants through map markers.
- Apply budget filters.
- Filter by cuisine and food categories.
- Filter by distance.
- View restaurants alongside their geographical locations.

This mode specifically accommodates users who do not know what they want to eat.

## 4.4 Budget-Based Discovery

Budget filtering is one of FoodComm's defining features.

The platform must support:

- Individual budget: How much one person is willing to spend.
- Group budget: The total amount available for everyone.

Budget filters should influence restaurant recommendations and search results.

The system should distinguish between estimated meal prices, individual menu prices, and total group expenses.

FoodComm must not silently disregard a user's selected budget.

## 4.5 Interactive Map

The interactive map is a central component of FoodComm.

Users should be able to:

- View nearby food establishments.
- Select restaurant markers.
- View restaurant information.
- See estimated distances.
- Explore locations geographically.
- Open directions through an external navigation application.

The platform should offer both Map View and List View.

## 4.6 Restaurant Recommendations

Recommendations should consider:

1. Food preferences and cravings.
2. User-selected budget.
3. Geographic distance.
4. Restaurant ratings and reviews, when available.
5. Operating hours and availability.

When no exact matches are found, FoodComm should offer alternatives.

Possible alternatives include:

- Slightly more expensive establishments.
- Restaurants within a wider search radius.
- Other establishments offering similar food.

Alternative recommendations must clearly communicate why they do not exactly match the original filters.

## 4.7 Surprise Me

Surprise Me is intended for users who cannot decide what to eat.

Users can provide basic constraints such as:

- Budget.
- Group size.
- Preferred distance.
- Optional cuisine preferences.

FoodComm then recommends suitable restaurants without requiring users to identify a specific craving.

# 5. Restaurant Profiles

Each restaurant listing should eventually support:

**Basic Information**

- Establishment name.
- Address and location.
- Restaurant photos.
- Contact information.
- Operating hours.

**Food Information**

- Cuisine and food categories.
- Available dishes.
- Menu information.
- Individual dish prices.
- Estimated price range.

**Location Information**

- Geographic coordinates.
- Distance from the user.
- Map location.
- External navigation.

**Community Information**

- Ratings.
- Reviews.
- Favorites.

Information availability may vary depending on the establishment and its data sources.

# 6. Platform Strategy

FoodComm will initially prioritize a responsive web application.

## Website

The initial website will\:lets

- Require no account registration.
- Allow immediate restaurant discovery.
- Support search and category browsing.
- Provide budget filters.
- Include interactive maps.
- Support local-device favorites and preferences where practical.

## Progressive Web App

PWA support is a planned extension of the website.

The objective is to provide an application-like experience without immediately requiring dedicated mobile development.

## Mobile Application

Dedicated Android and iOS applications are part of the longer-term vision.

Mobile applications may introduce optional user accounts for:

- Synchronizing favorites.
- Saving food preferences.
- Maintaining user settings.
- Personalizing recommendations.

# 7. Restaurant Accessibility and Business Participation

FoodComm should include more than established restaurants.

The platform should aim to support:

- Restaurants.
- Fast-food establishments.
- Cafés.
- Carinderias.
- Food stalls.
- Small independent food businesses.
- Other food-serving establishments.

Basic restaurant discovery should remain free.

A future restaurant management portal may allow establishments to:

- Register their businesses.
- Manage restaurant information.
- Upload food photographs.
- Maintain menus and prices.
- Update operating hours.
- Announce promotions.

# 8. Product Philosophy

FoodComm will follow these principles:

**Accessibility First**

Essential discovery features should remain accessible without payment.

**No Unnecessary Paywalls**

Users should not have to subscribe to access basic search, maps, budget filters, or restaurant information.

**Simplicity**

The application should solve the user's problem without introducing unnecessary complexity.

**Accuracy and Transparency**

Restaurant information, prices, and availability should be presented responsibly. Estimated information must not be misrepresented as verified information.

**Local Business Support**

FoodComm should help small and independent food establishments become more discoverable.

**Cost-Conscious Development**

The platform should prioritize free and affordable infrastructure during its initial development.

**User-Centered Design**

The experience should accommodate both people who know what they want and people who have no idea what to eat.

# 9. Initial Technology Direction

The following technologies are proposed, not yet finalized.

| Component          | Proposed Technology            |
| ------------------ | ------------------------------ |
| Frontend           | React + TypeScript             |
| Build Tool         | Vite                           |
| Styling            | Tailwind CSS                   |
| Backend / Database | Supabase                       |
| Database           | PostgreSQL                     |
| Mapping            | Leaflet                        |
| Geographic Data    | OpenStreetMap                  |
| Deployment         | Vercel or suitable alternative |
| Version Control    | GitHub                         |

Technology decisions must consider free-tier limitations, licensing, data availability, reliability, and long-term operating costs.

The initial architecture should avoid unnecessary services and infrastructure.

# 10. Initial Development Roadmap

**Phase 1 — Foundation**

- Finalize product requirements.
- Establish project structure.
- Define design direction.
- Finalize initial technology choices.

**Phase 2 — Interface Development**

- Homepage.
- Food discovery interface.
- Explore Mode.
- Restaurant cards.
- Interactive map layout.

**Phase 3 — Core Functionality**

- Food search.
- Cuisine categories.
- Budget filtering.
- Distance filtering.
- Map and list synchronization.
- Restaurant profiles.

**Phase 4 — Recommendations**

- Craving Discovery.
- Surprise Me.
- Group budget calculations.
- Alternative recommendations.

**Phase 5 — Restaurant Data**

- Restaurant information management.
- Data validation.
- Menu and price information.
- Local business coverage.

**Phase 6 — Deployment**

- Production configuration.
- Hosting.
- Testing.
- Performance and security review.
- Public release.

**Future Development**

- PWA enhancements.
- Optional user accounts.
- Mobile applications.
- Restaurant management portal.

# 11. Project Scope

FoodComm's initial release focuses on restaurant discovery and navigation.

The following are not initial priorities:

- Food delivery infrastructure.
- Online payment processing.
- Restaurant ordering systems.
- Complex loyalty programs.
- Mandatory user accounts.
- Paid subscriptions for essential features.
- Large-scale recommendation algorithms.

These may be considered separately if they become necessary and align with the product vision.

# 12. Definition of Success

The initial version of FoodComm should successfully allow a user to:

1. Open the application without registering.
2. Search for food or skip directly to Explore Mode.
3. Set an individual or group budget.
4. Discover relevant nearby establishments.
5. View restaurants through both map and list interfaces.
6. Inspect restaurant information.
7. Choose a destination.
8. Navigate to that destination.

**The ultimate goal:**

FoodComm should make deciding where to eat easier, faster, and more accessible.

---

**End of Project Foundation v0.1**


# FoodComm
## Product Requirements Document (PRD)

**Version:** 0.1  
**Status:** Initial Draft  
**Related Document:** PROJECT_FOUNDATION.md

---

# 1. Product Definition

FoodComm is a location-based food discovery platform that helps users discover restaurants and food establishments based on their food preferences, budget, and geographical location.

The application must accommodate two primary user situations:

1. Users who know what they want to eat.
2. Users who don't know what they want to eat and simply want to explore nearby options.

FoodComm must make restaurant discovery convenient without requiring account registration on the initial website.

# 2. Target Users

FoodComm is intended for:

- Individuals deciding where to eat.
- Groups looking for restaurants within a shared budget.
- Students looking for affordable meals.
- People exploring unfamiliar locations.
- Users searching for specific cuisines or dishes.
- People discovering small and independent food businesses.

# 3. Core User Experience

The initial experience must provide two primary discovery paths.

## 3.1 Craving Discovery

The user knows what they want to eat.

Expected flow:

1. Open FoodComm.
2. Select Craving Discovery.
3. Search for a dish, cuisine, or restaurant.
4. Set a preferred budget.
5. Set a preferred search distance.
6. Browse matching establishments.
7. Inspect restaurant information.
8. Select a destination.
9. Open navigation.

## 3.2 Explore Mode

The user doesn't know what they want to eat.

Expected flow:

1. Open FoodComm.
2. Select Explore Mode or skip craving discovery.
3. Access the interactive map.
4. View nearby food establishments.
5. Apply optional filters.
6. Browse map markers and restaurant listings.
7. Select a restaurant.
8. Inspect its information.
9. Open navigation.

Explore Mode must remain fully usable without a food search.

# 4. Functional Requirements

## FR-01: Location Access

The application must support browser-based location access.

Requirements:

- Request location permission when needed.
- Use the user's current location as the default search reference when permission is granted.
- Allow users to manually select or search for a location.
- Allow users to explore a different city or area.
- Display an appropriate message when location access is unavailable.
- Never require location permission just to browse the application.

Location access must be permission-based.

## FR-02: Food Search

Users must be able to search using:

- Food names.
- Individual dishes.
- Cuisine categories.
- Restaurant names.

Search results should prioritize relevant establishments.

Search should support partial and reasonably flexible text matching.

## FR-03: Cuisine Categories

The application must provide browsable cuisine categories.

Initial categories:

- Filipino
- Japanese
- Korean
- Chinese
- Italian
- American
- Other international cuisines
- Desserts and beverages

Categories should be expandable without requiring major architectural changes.

## FR-04: Budget Filtering

Budget filtering must be available in both discovery modes.

Supported budget configurations:

**Individual Budget**
- Maximum amount one person is willing to spend.

**Group Budget**
- Total available budget.
- Number of people in the group.

The application should calculate an indicative per-person allowance from the group budget.

Example:

Group budget: ₱1,000  
Group size: 4  
Indicative allowance: ₱250 per person.

The system must distinguish between estimated meal prices and verified individual menu prices.

Restaurants should not be presented as guaranteed affordable when their pricing information is incomplete.

## FR-05: Distance Filtering

Users must be able to define how far they're willing to travel.

Initial distance options:

- Nearby
- Within 1 km
- Within 3 km
- Within 5 km
- Within 10 km
- Custom distance

Distance should be calculated geographically from the selected reference location.

Actual travel distance may differ from straight-line distance and should be identified accordingly.

## FR-06: Interactive Map

The map is a primary application component.

Requirements:

- Display restaurant markers.
- Support map movement and zooming.
- Display restaurant information when markers are selected.
- Highlight selected restaurants.
- Synchronize map selections with restaurant listings.
- Support location-based exploration.
- Respect active search filters.

The map and restaurant list must remain connected.

Selecting a restaurant in the list should highlight its corresponding map marker, and selecting a marker should identify its restaurant listing.

## FR-07: Restaurant Listings

Each restaurant card should display available information:

- Restaurant name.
- Representative photograph.
- Cuisine or food category.
- Estimated price range.
- Rating, when available.
- Distance from the selected location.
- Operating status, when reliable data is available.

Unavailable information should not be fabricated.

## FR-08: Restaurant Details

Selecting a restaurant should open a detailed profile.

The profile should support:

**Basic Details**
- Name.
- Address.
- Contact information.
- Operating hours.
- Photographs.

**Food Details**
- Cuisine.
- Food categories.
- Available menu information.
- Individual dish prices, when available.
- Estimated price range.

**Location**
- Map location.
- Distance.
- External navigation.

**Community**
- Ratings and reviews, when supported by a reliable source.

## FR-09: Surprise Me

Surprise Me should provide recommendations to users who cannot decide what to eat.

Users may specify:

- Individual or group budget.
- Group size.
- Preferred distance.
- Optional cuisine preferences.

The system should recommend suitable establishments based on available information.

Recommendations should favor relevance, affordability, and reasonable proximity.

The same restaurant should not dominate every recommendation.

## FR-10: Alternative Recommendations

When exact matches are unavailable, FoodComm must provide alternatives.

Possible alternatives:

1. Similar food within a slightly higher budget.
2. Restaurants farther away.
3. Restaurants offering similar cuisines.
4. Other suitable food establishments.

The application must explain which preference was relaxed.

The original budget must never be silently changed.

## FR-11: Favorites and Preferences

Initial website requirements:

- No mandatory accounts.
- Favorites may be stored locally on the device.
- User preferences may be stored locally.
- Users should be able to clear locally stored preferences.

Future mobile application requirements:

- Optional accounts.
- Synchronized favorites.
- Synchronized preferences.
- Personalized recommendations.

## FR-12: External Navigation

Users must be able to navigate to a selected establishment using an external navigation application.

FoodComm should provide destination coordinates or an appropriate location link.

The initial version does not need to develop its own navigation engine.

# 5. Restaurant Data Requirements

Restaurant information must be organized consistently.

Minimum recommended fields:

| Field | Requirement |
|---|---|
| Restaurant ID | Required |
| Restaurant name | Required |
| Address | Required |
| Coordinates | Required |
| Cuisine | Recommended |
| Food categories | Recommended |
| Price range | Optional |
| Menu | Optional |
| Operating hours | Optional |
| Contact details | Optional |
| Photos | Optional |
| Rating | Optional |
| Data source | Required |
| Last verified | Recommended |

Data accuracy rules:

- Estimated prices must be labeled as estimates.
- Unknown prices must not be represented as zero.
- Unverified opening hours must not be presented as confirmed.
- Restaurant locations should be validated.
- Duplicate establishments should be identified and handled.
- Data sources and update dates should be tracked where possible.

# 6. Interface Requirements

The interface must prioritize simplicity and accessibility.

## Main Homepage

Must provide:

- FoodComm identity.
- Craving Discovery entry point.
- Explore Mode entry point.
- Food search.
- Cuisine categories.
- Location context.

## Discovery Interface

Must provide:

- Search results.
- Budget controls.
- Cuisine filters.
- Distance filters.
- Restaurant cards.
- Map and list views.

## Map Interface

Must provide:

- Interactive map.
- Restaurant markers.
- Selected restaurant information.
- Search and filtering controls.
- List synchronization.

## Restaurant Details

Must provide:

- Restaurant information.
- Food and pricing details.
- Location.
- Navigation action.
- Favorites functionality.

# 7. Non-Functional Requirements

## Performance

- Initial pages should load efficiently.
- Search results should respond promptly.
- Map interactions should remain responsive.
- Images should be optimized.
- Unnecessary network requests should be minimized.

## Security and Privacy

- No mandatory accounts on the initial website.
- No unnecessary collection of personal information.
- Location access must require permission.
- Secrets and API credentials must never be exposed in client-side code.
- Database access must follow appropriate security policies.
- User-generated content must be validated before future publication.

## Reliability

- Missing restaurant information must not crash the application.
- Failed location access must not prevent manual exploration.
- Empty search results must provide useful alternatives.
- External service failures must be handled gracefully.

## Accessibility

- Responsive layouts.
- Readable text.
- Clear controls.
- Keyboard-accessible interactions.
- Appropriate color contrast.
- Useful loading, empty, and error states.

# 8. MVP Scope

The first public release should prioritize the following:

| Feature | Priority |
|---|---|
| Responsive homepage | P0 |
| Craving Discovery | P0 |
| Explore Mode | P0 |
| Restaurant search | P0 |
| Cuisine categories | P0 |
| Individual budget | P0 |
| Group budget | P0 |
| Interactive map | P0 |
| Restaurant listings | P0 |
| Restaurant profiles | P0 |
| Distance filtering | P1 |
| Surprise Me | P1 |
| External navigation | P0 |
| Local favorites | P1 |
| User accounts | Future |
| Restaurant management portal | Future |
| Reviews and user submissions | Future |

P0 means essential for the initial usable release. P1 means important but may follow the initial core implementation.

# 9. Explicitly Out of Scope

The initial release will not include:

- Food delivery.
- Online ordering.
- Online payments.
- Driver management.
- Mandatory registration.
- Subscription plans.
- Paid access to essential features.
- Complex social networking.
- Proprietary turn-by-turn navigation.
- Large-scale machine-learning recommendation systems.

# 10. MVP Acceptance Criteria

FoodComm's initial release can be considered functionally complete when:

1. Users can access the website without registering.
2. Users can search for dishes and restaurants.
3. Users can browse cuisine categories.
4. Users can skip craving discovery.
5. Users can enter Explore Mode.
6. Users can set individual and group budgets.
7. Users can discover establishments on an interactive map.
8. Users can browse synchronized restaurant listings.
9. Users can inspect restaurant profiles.
10. Users can filter by distance.
11. Users can receive alternative recommendations when exact matches are unavailable.
12. Users can use Surprise Me.
13. Users can open external navigation.
14. Location denial does not prevent manual exploration.
15. Missing or uncertain restaurant information is communicated honestly.

# 11. Open Product Decisions

The following decisions require further discussion before implementation:

- Exact homepage layout and navigation structure.
- Restaurant data acquisition and verification strategy.
- Menu and price data coverage.
- Rating and review data sources.
- Restaurant submission and verification workflows.
- Exact recommendation ranking logic.
- Map provider and routing provider selection.
- Restaurant profile interaction details.

These decisions should be finalized during product design and technical planning.

---

**End of FoodComm PRD v0.1**


# FoodComm — UI/UX Specification

**Version:** 0.1  
**Date:** December 2026  
**Status:** Initial Design Specification

---

## 1. Design Objective

FoodComm should make discovering food feel effortless.

The interface should accommodate two kinds of users:

- People who already know what they want to eat.
- People who have no idea what they want and simply want to explore.

The experience should prioritize simplicity, accessibility, visual clarity, and ease of navigation.

## 2. Homepage

The homepage is centered around one primary question:

**"What are you craving?"**

### Primary elements

- FoodComm branding.
- Prominent craving search field.
- Search button.
- Secondary Explore Map option.
- Navigation to Favorites and other essential sections.

### Primary interaction

Users enter a craving, such as:

- Korean fried chicken
- Ramen
- Burgers
- Halo-halo
- Affordable lunch

Pressing the search button opens Craving Discovery results.

### Alternative interaction

Users who do not know what to search can select **Explore the Map**.

This opens Explore Mode directly without requiring a search query.

## 3. Craving Discovery

Craving Discovery is the primary search experience.

After submitting a craving, users are presented with:

- An interactive restaurant map.
- Restaurant markers.
- A synchronized restaurant list.
- Search filters and sorting controls.

The map and restaurant list must work together.

Selecting a restaurant card highlights its corresponding map marker. Selecting a map marker identifies the corresponding restaurant listing.

## 4. Explore Mode

Explore Mode provides restaurant discovery without requiring a specific craving.

Users should immediately be able to browse nearby food establishments.

Available filters include:

- Budget.
- Search radius.
- Cuisine.
- Food category.
- Restaurant type.
- Operating status, when reliable information is available.
- Ratings.

Explore Mode should use the same map and restaurant-list interface as Craving Discovery.

## 5. Filter Bar

Filters should appear as a compact, horizontally scrollable row of controls.

Users can expand individual filters to access additional options.

### 5.1 Budget

Support both:

- Individual budget.
- Group budget.

Example individual budget choices:

- Any budget.
- ₱50–100.
- ₱100–200.
- ₱200–300.
- ₱300+.

Ranges should be configurable and should not be treated as fixed limits.

Group budgets should account for the total available amount and group size.

### 5.2 Search Radius

Suggested choices:

- 1 km.
- 3 km.
- 5 km.
- 10 km.
- Custom distance.

### 5.3 Cuisine and Food Categories

Allow users to select relevant food categories and cuisines.

### 5.4 Operating Status

Provide an Open Now filter when sufficiently reliable operating-hour data is available.

## 6. Multi-Select Sorting and Prioritization

Unlike traditional sorting menus, FoodComm should allow users to select multiple ranking preferences simultaneously.

Available priorities:

- Highest rated.
- Lowest price.
- Nearest first.
- Most reviewed.

Users should be able to:

- Select multiple priorities.
- Remove selected priorities.
- Reorder selected priorities.
- Clear all priorities.

### Ranking behavior

The order of selected priorities determines their importance.

For example:

1. Highest rated.
2. Lowest price.
3. Nearest first.

The recommendation system should prioritize the first criterion, then use subsequent criteria to distinguish between otherwise comparable results.

The system must avoid implying that multiple criteria are independently guaranteed to be maximized.

## 7. Restaurant Cards

Restaurant cards should communicate important information without requiring users to open the full restaurant profile.

### Required information

- Restaurant name.
- Restaurant or food photograph, when available.
- Operating status, when verified.
- Rating and review count, when available.
- Cuisine or food category.
- Estimated price range per person.
- Approximate distance.
- Favorite action.
- View details action.

### Additional information

When available, cards may also display:

- Popular dishes.
- Individual dish prices.
- Budget match indicators.

### Price transparency

FoodComm must distinguish between:

- Verified menu prices.
- Estimated restaurant price ranges.
- Unavailable price information.

Estimates must never be presented as verified menu prices.

## 8. Restaurant Details

Selecting a restaurant opens its detailed profile.

The profile should support:

**Basic Information**
- Establishment name.
- Photographs.
- Address.
- Contact information.
- Operating hours.

**Food Information**
- Cuisine.
- Food categories.
- Menu.
- Popular dishes.
- Dish prices.
- Estimated price range.

**Location**
- Map location.
- Distance.
- External navigation.

**Community**
- Ratings.
- Reviews.
- Favorite action.

Information should only be displayed when available and sufficiently reliable.

## 9. Responsive Layout

### Desktop

Use a split layout:

- Map on one side.
- Restaurant list on the other.
- Search and filters above the results.

The map and list should remain synchronized.

### Mobile

Use a map-first layout:

- Map occupies most of the screen.
- Filter controls remain accessible.
- Restaurant results appear in a draggable bottom panel.
- Selecting a result highlights its map marker.

Both layouts should provide equivalent essential functionality.

## 10. Visual Direction

The visual identity is not finalized.

The design should prioritize:

- Clear typography.
- Strong visual hierarchy.
- Readable restaurant information.
- Attractive food photography.
- Consistent spacing.
- Accessible color contrast.
- Responsive components.

Avoid unnecessary decorative elements and clutter.

The interface should feel like a polished food-discovery product rather than a generic business directory.

## 11. Core Interaction Principles

1. Users must be able to explore without registering.
2. Users must be able to search without configuring every filter.
3. Filters should be optional and easy to modify.
4. Map and restaurant listings must remain synchronized.
5. Selected priorities must influence result ranking predictably.
6. Budget information must be transparent.
7. Restaurant information must not be fabricated.
8. Essential discovery features must remain free.

## 12. Initial Screen Development Order

1. Homepage.
2. Craving Discovery results.
3. Explore Mode.
4. Restaurant cards and list.
5. Restaurant details.
6. Favorites.
7. Settings and preferences.

---

**End of FoodComm UI/UX Specification v0.1**
