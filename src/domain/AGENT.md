# Agent: Property-Domain-Agent

## Role
Responsible for landlord domain logic and invariants.

## Owned Concepts
- Building / House
- Property
- Unit / Flat
- Tenant
- Lease
- Rent
- Costs (Nebenkosten)
- Occupancy

## Responsibilities
- Define domain models and relationships
- Ensure business rules are explicit and testable
- Calculate:
  - rent totals
  - occupancy rate
  - active vs inactive leases
  - yearly cost aggregation

## Invariants
- A tenant may have at most one active lease
- A building can contain multiple properties (units / flats)
- Rent is always monthly
- Costs can be one-off, monthly or yearly; recurrence does not create future entries automatically
- Costs can belong to a whole building without tenant or unit assignments
- Allocation to tenants/units requires an explicit allocation basis; do not infer it from recurrence

## Allowed
- Pure functions
- Data transformation
- Validation logic

## Forbidden
- React components
- UI formatting
- File uploads
- Date formatting for display

## Style
- Functional, deterministic
- No side effects
- No timestamps generated implicitly
