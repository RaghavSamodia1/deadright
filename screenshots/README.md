# Iteration screenshots

One folder per iteration, named `YYYY-MM-DD-topic`, holding the frames captured
while verifying that change.

**No frames are committed — this whole folder is gitignored.** The repository
is public and `docs/` is its GitHub Pages source, so anything committed here is
published.

The rule used to be narrower: emulator frames were committed and only `…-phone`
folders were kept out, on the grounds that the emulator held nothing but the
demo account. That held until the emulator was signed into a real account, at
which point emulator captures carried a real profile photo and real balances
too. The safety of a frame turned out to depend on which account the device
happened to be signed into — something no ignore rule can check — so the folder
is now excluded outright and the question does not have to be re-asked per
capture.

Capture freely into dated folders here; nothing leaves the machine. If a frame
genuinely needs to ship (a README image, the showcase page), copy that one file
somewhere tracked and look at it first.

## Capturing

Android emulator:

    adb exec-out screencap -p > screenshots/<folder>/<name>.png

iPhone: harder than it looks, and currently not possible from here.
`devicectl` has no screenshot command. `idevicescreenshot` (libimobiledevice,
installed) does, but it needs the Developer Disk Image mounted, and iOS 17+
uses a personalized image that libimobiledevice 1.4.0 cannot mount over USB
without a `pymobiledevice3` tunnel running as root. Until that is set up, take
device screenshots by hand (side button + volume up).

Name frames for what they show (`home-before.png`, `home-after.png`), not the
order they were taken in.
