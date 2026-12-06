# Strike Trio Monitor — install

The runner for the Strike Trio Monitor phone panel. On a Mac with Homebrew, in Terminal:

```
curl -fsSL https://raw.githubusercontent.com/Bekind-Labs/strike-trio-monitor-install/main/install.sh | bash -s -- <project folder>
```

It installs what is missing (Node 24, adb, tmux), sets Terminal to ask before closing a Dev window, installs the
runner, opens its setup page and puts the project on the panel. Running it again changes nothing already in place.
The runner updates itself from this repository's `main`.

The R1 panel app is `r1-panel.apk`, signed with the one release key (certificate SHA-256 `8430d4bc1a195c1c70bf17e53296da2138d4e031b0172fe33a553af84c60bdf5`).
