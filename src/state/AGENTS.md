Saves live in a rotation ring: `toolhouse_app_state` plus
`toolhouse_app_state_backup_1/2` (see `SAVE_SLOT_KEYS`). The first key
must stay readable by older builds. Never delete or rename keys —
players lose progress.

New GameState field: add a default in `DEFAULT_*` and a handler for
old saves (see `migrateShopToIds` / `OLD_KEYS`). Never delete or
rename keys — players lose progress.

A screen must call cleanup for `subscribe()`/`start*Observer` subscriptions
and for the Pixi context, otherwise it leaks when returning to the menu.
