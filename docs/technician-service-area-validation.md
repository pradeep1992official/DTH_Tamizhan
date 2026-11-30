Technician service areas
=======================

The first PIN is the base district. Every other PIN must belong to that district or share a direct boundary with it. Chaining across neighbours is not allowed. Only Tamil Nadu PINs are accepted. Postal locations are resolved server-side using https://www.postalpincode.in/Api-Details with a 10-second timeout and bounded 24-hour in-memory cache. Failures block validation and can be retried. Location data is stored at submission and revalidated before approval, including legacy applications. Client-provided district labels are never trusted.

The 38-district adjacency table is derived from shared boundary vertices (more than one shared vertex) in https://github.com/datta07/INDIAN-SHAPEFILES/blob/master/STATES/TAMIL%20NADU/TAMIL%20NADU_DISTRICTS.geojson, retrieved 2026-11-30. Names are normalised to the application's district vocabulary. MIT attribution is in tn-district-boundaries-LICENSE.txt. Update the table when administrative boundaries change. Postal providers may retain older district names; unrecognised or ambiguous districts are blocked rather than guessed.
