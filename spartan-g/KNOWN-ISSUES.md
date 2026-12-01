# Known issues

- Students cannot cancel accepted appointments themselves. The deployed-source
  `origin/main` Firestore rules permit student cancellation only while an
  appointment is `requested`; accepted appointments require counselor/facilitator
  assistance. The mobile app explains this and the service returns the same
  guidance instead of exposing a permission error.
