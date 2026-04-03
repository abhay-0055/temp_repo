# FR-15 — Upload Assets

## Requirement
Admin uploads up to 3 logo PNG files and 1 background music MP3 into a shared asset library,
which is then used when configuring events.

## Inputs
- Logo 1 / Logo 2 / Logo 3 — PNG files (max 2 MB each; transparent background recommended)
- Background music — MP3 file (max 20 MB)

## Outputs
- Assets stored in an app-managed directory (not in the OS filesystem directly accessible to renderer)
- Assets available for selection in Settings → Events when creating or editing an event

## Constraints
- **Admin only**
- Uploading a new file to a slot **replaces** any existing file in that slot
- **No OS filesystem navigation exposed to the renderer** — uses Electron's system file dialog internally; raw path is never shown to the user
- Files stored locally alongside the SQLite database; never synced to cloud
- AC-13: Admin uploads logo PNG and music MP3 without navigating the OS filesystem outside the app

## UI Details

### Logo Library section
- Displays up to 5 logo cards (filename label + **Remove** button per card)
- **+ Upload Logo** button opens Electron file dialog filtered to PNG
- Uploaded logos appear immediately in the library

### Music Library section
- Lists uploaded MP3 files (filename, duration, **Remove** button)
- **+ Upload Music** button opens Electron file dialog filtered to MP3

### Info note (displayed in UI)
> Files are selected via the Electron system dialog. No raw filesystem path is exposed to the renderer.
> Assets are stored locally alongside the database and are not synced to cloud.

## Wireframe Reference
- `@docs/wireframes/11-settings-assets.svg` — Logo Library card grid + Music Library list
