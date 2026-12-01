# Changelog

All notable changes to `@ranza/food-and-beverage` will be documented in this file.

## 0.0.0

- Initial release (ADR 0077, proposed): outlets, menus, modifiers, recipes and meal plans; orders taken line by line with the price, modifiers and tax frozen on the line; firing that takes each recipe from stock once or refuses the whole order; a kitchen board of tickets that move one step at a time; discounts and voids with a reason; settlement to a Guest's open Folio as one charge with a tax line per rule, or in cash or by card, or as a meal plan's own meal; every write a gated database command that audits and publishes in the same transaction.
