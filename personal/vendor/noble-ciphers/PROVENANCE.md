# Noble Ciphers source snapshot
Source: https://github.com/paulmillr/noble-ciphers/tree/d9e8a6a599e7ed729d9be03854c46a3c73bd9a79
Release 2.4.0 (signed tag 4b0040dd772f0de985bd8cc2d1cf46dfa3a62b43; GitHub API verification valid). The maintainer's security policy supports >=2.4.0. The library was independently audited at 1.0.0; this is not a claim of an independent audit of 2.4.0.

Unmodified Git blobs (only these three TS modules, plus MIT license):
- src/aes.ts: 04f56a7fb94ecd5afb21f71eed54ce634a48e63f
- src/_polyval.ts: 8b1f5492e531f3b4641acaceea7f48854537c569
- src/utils.ts: 614f7663bfca8d62c85d0d5a4d68a5603f03efb3
- LICENSE: 5a53d5f181739a33f6ea3e58bd464f4ec25cd458

No remote runtime loading and no npm transitive dependencies. Only gcm is imported by the personal script adapter. Browser still uses native WebCrypto. AES T-table timing limitations apply; the transport is local, short-lived, with random nonces and authenticated encryption. Verify blob identity and cross-implementation tests before updating.
