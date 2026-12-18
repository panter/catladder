---
"catladder": patch
---

Removed the `catladder project worktime` joke command. It piped a remote script from a URL shortener into `bash` (`curl … | bash`), which supply-chain scanners rightly flag in a published package.
