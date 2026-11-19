# Add live showtime search with adjacent-seat suggestions

Cinema customers should be able to find seats together within a total budget and open the matching screening in the existing seat picker. This is the first milestone of the [portfolio implementation plan](PORTFOLIO-IMPLEMENTATION-PLAN.md).

## Scope

- Add a search endpoint and catalog filters for movie title, date, earliest time, group size and total budget.
- Search upcoming screenings and read current seat availability without locking or updating inventory.
- Return up to three screenings, each with its cheapest matching seat group and total price.
- Open the existing seat picker and refresh availability before preselecting a suggestion.

## Acceptance criteria

- A matching group contains consecutive seat numbers in one row and on one side of the displayed aisle.
- The displayed total comes from database prices and satisfies the selected budget comparison.
- A group that became unavailable opens an updated map with no stale preselection.
- A search with zero matches leaves the filters editable.
- Finding or opening a suggestion never reserves seats. The existing **Reserve seats** action creates the hold.
