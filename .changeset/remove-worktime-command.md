---
"catladder": patch
---

Removed the `catladder project worktime` and `catladder fun starwars` joke commands. `worktime` piped a remote script from a URL shortener into `bash` (`curl … | bash`) and `starwars` opened a raw telnet connection, both of which supply-chain scanners rightly flag in a published package.
