# Project engineering rules

- Photo albums remain on `works.photos` and use existing work permissions so albums and videos share dashboard publishing controls.
- Public gallery retrieval runs in `import-work-photos` with caller authentication, admin role checks and allowlisted destinations to protect privileged storage access.
- Generate photo display and thumbnail variants in the browser; use thumbnails in grids and full-size variants in the viewer to reduce transfer size without external image processing.