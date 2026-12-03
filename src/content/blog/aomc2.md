---
title: 'AoMC x64 Day 2'
description: 'day2'
pubDate: 2026-12-03
tags: ['AoMC', 'coding']
---

### But Why Tho? 
For day 2 of Advent of Machine Code (x64), I figure I'll kick off
by explaining some more of my rationale. What is the ultimate
goal, if any, and why I'm spending time on this? Well, there's no
"there" there, but more of a direction that I can hopefully
explain. After spending the last couple of years on and off
playing around with x64 assembly, I found myself curious about how
the assembler encodes my instructions and how it, and the linker,
produce the final artifact--the exe. 

So one reason is: it's to satisfy my curiosity and to
learn. Another thing that I've been wondering is, "Is it
possible to program a decently sophisticated program in pretty
much raw machine code?" Of course the answer is, "Technically yes,
but it'll hurt!" But then I found myself wondering if there might
be some lightweight text manipulation directives that I could
implement that keep the raw machine code but give me enough
leverage to maintain some level of sanity. I've done enough of
this in raw machine code to see where the major points of friction
are. Some of them can be avoided and worked around, and others--I
think--will require some lightweight constructs to help manage.

As for the ultimate goal, I think for these 25 entries it'll be
to have written a program in raw machine code, like what I wrote
on Day 1, that will take in machine-code source and output an
executable. So a program that can then essentially build itself.
So, I start with a machine code source, `s0`, that's written in
the exhaustive style that relies on `findstr` and `certutil` like
before. `s0` will produce an executable, `p0`. Then I can have
another machine code text, `s1`, that gets built by `p0` and
produces a byte-for-byte identical executable to `p0` but is
written in the new style that adds some creature comforts. I'll
define the feature-set most likely on Day 3.

### Today's Objective
So on Day 1, I showed how to write the most straightforward
example I could think of--a program that simply returned a number.
All that work and not even a simple "Hello, World"? So that's what
I'll do today. Since I'm on Windows, writing out to the console
requires linking `kernerl32.dll` and importing a few functions. 

As I write this, I'm realizing that there's no way to make this
short and end up with something that prints to the console without
glossing over some part of how I got there. So I'm going to focus
this day on getting the necessary dll imports (linking) working
and then on Day 3, I'll make the code changes to actually execute
the necessary instructions to call the functions to print to the
console. There's a lot to unpack when it comes to instruction
encoding and how to interpret the Intel/AMD documentation as well
as the Microsoft ABI/Calling convention!

### Hello Turtles
So in order to print to console, I needed to link `kernel32.dll`
and import a few functions: `GetStdHandle` and `WriteConsoleA`.
The first thing to update is:
```machinecode
; == PE Signature and IMAGE_FILE_HEADER ==
; 40:50 45 00 00 (PE00 signature)
; :64 86 (Machine x86_64)
; :02 00 (NumberOfSections)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 50 45 00 00 64 86 02 00 00 00 00 00 00 00 00 00
```
The `NumberOfSections` is now set to `2` instead of `1` since I'll
be adding a new section.

The new section counts as initialized data, so I had to set
that field now (it was previously zeroed).
```machinecode
; 60:00 04 00 00 (SizeOfInitializedData)
; 68:00 10 00 00 (AddressOfEntryPoint)
; :00 10 00 00 (BaseOfCode)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 04 00 00 00 00 00 00 00 10 00 00 00 10 00 00
```
Now it's `0x400` so the new (`.idata`) section should be that big. 

The next thing I had to remember--after lots of head scratching--
was that the `SizeOfImage` field needs to be updated to account for
the new section too! This sort of mistake will be a lot harder to
make once I've implemented some directives.

```machinecode
; 90:00 40 00 00 (SizeOfImage) 0x4000 instead of 0x2000
; :00 02 00 00 (SizeOfHeaders)
; 9C:03 00 (Subsystem: CUI)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 40 00 00 00 02 00 00 00 00 00 00 03 00 00 00
```
The `SizeOfImage` is the size of the image when loaded into virtual
memory--the size on disk is much smaller.
Since I need to add a section for imports (`.idata`). The next
thing to set up was the "Data Directory" for the `.idata` table:
```machinecode
; D0: 00 20 00 00 (RVA)
; :00 04 00 00 (Size) 1024 bytes 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 20 00 00 00 04 00 00 00 00 00 00 00 00 00 00
```
The RVA of the `.idata` is at `0x2000` and I gave it 1KB
(`0x400`).


### .idata Section Header
This is where the imports are handled.
```machinecode
; .idata
; 170:2E 69 64 61 74 61 00 00 (Name)
; 178:00 04 00 00 (VirtualSize)
; 17C:00 20 00 00 (VirtualAddress)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 69 64 61 74 61 00 00 00 04 00 00 00 20 00 00

; 180:00 04 00 00 (SizeOfRawData)
; :00 04 00 00 (PointerToRawData)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 04 00 00 00 04 00 00 00 00 00 00 00 00 00 00

; 194: 40 00 00 C0 (Characteristics)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 40 00 00 C0 00 00 00 00 00 00 00 00
 ```
Just like the text section, I provide a name, virtual size/address
etc. The size, again, is `0x400` bytes and it begins at RVA
`0x4000` and the size of the raw data is `0x400` as well as the
pointer to the raw data. (`0x200` for headers + `0x200` for
`.text` puts the `.idata` at `0x400`). The characteristics value
is different here. The constants I am using here are:
```
; This tags it as initialized data
IMAGE_SCN_CNT_INITIALIZED_DATA 0x40
; This tags it as readable, just like .text
IMAGE_SCN_MEM_READ 0x40000000 
; And this tags it as writable...
IMAGE_SCN_MEM_WRITE 0x80000000
```
The `.idata` section needs to be writable because the OS needs to
write the resolved addresses of the imported symbols into the
import address table. So `OR`ing these together gives me the
constant of `0xC0000040`. Again, it's flipped around in the
characteristics field in the file because it's little-endian.

### Import Directory Table
The `.idata` section begins with the Import Directory Table which
has an entry for each dll that the program wants to link at load
time.

```machinecode
; 400:28 20 00 00 (OriginalFirstThunk) (ILT)
; 40C:E0 21 00 00 (Name)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 28 20 00 00 00 00 00 00 00 00 00 00 E0 21 00 00

; 410:08 21 00 00 (FirstThunk) (IAT)
; :00 00 00 00 00 00 00 00 00 00 00 00
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 08 21 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
The first field is the Relative Virtual Address (RVA) of what's
called the Import Lookup Table (ILT). The ILT is the list of the
actual symbols to import from the dll.

I skipped the timestamp and forwarder chain both of which are not
necessary to fill in. The Name is the RVA that points to the name
string of the dll. And the last field is the RVA to the Import
Address Table which is ultimately where the symbol addresses will
be loaded at load time. Keep in mind that this section starts at
RVA 0x2000 and that maps to the file address 0x400. This is one of
the areas where it can get kind of confusing to keep track of--I
constantly have to translate between the two.

This table is terminated by 20 bytes of zeros.
```machinecode
; 420:00 00 00 00 00 00 00 00
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 
```
Each entry is 20 bytes and the end of the table is marked by an
all null entry. The other 12 zero bytes were added above after the
IAT address.

### Import Lookup Table

Each entry is 8 bytes and points to an entry in the Hint/Name
Table. The Hint/Name table contains a 16 bit hint which is an
index in the export table of the dll for the loader to start
searching from. The name field is a variable length,
null-terminated string of the symbol to import. Here's the table
already pointing to some spots that don't exist yet:
```machinecode
; Import Lookup Table
; 428:20 22 00 00 00 00 00 00 (RVA of ExitProcess) (0x2220)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 00 00 00 00 20 22 00 00 00 00 00 00

; 430: 2E 22 00 00 00 00 00 00 (RVA of GetStdHandle) (0x222E)
; 438: 3E 22 00 00 00 00 00 00 (RVA of WriteConsoleA) (0x223E)
 2E 22 00 00 00 00 00 00 3E 22 00 00 00 00 00 00
```
So these are the three functions I chose to import. `ExitProcess`
is useful for early exits and debugging. `GetStdHandle` is needed
to get the file handle for standard output and `WriteConsoleA` is
used to write to the console.
```machinecode
; 440: 00 00 00 00 00 00 00 00 (terminator) 
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
Again, a zero-filled entry marks the end of the table.

### Import Address Table

There's a bunch of extra padding space before this table to allow
the ILT to grow when more functions are added. This is where the
loader binds the addresses from the dll. So I added the same
entries as the ILT--they'll get replaced by the loader with the
resolved symbol addresses.

```machinecode
; 508:20 22 00 00 00 00 00 00 (ExitProcess Thunk) < RVA (0x2108)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 00 00 00 00 20 22 00 00 00 00 00 00

; 510:2E 22 00 00 00 00 00 00 (GetStdHandle Thunk) < RVA (0x2110)
; 518:3E 22 00 00 00 00 00 00 (WriteConsoleA Thunk) < RVA (0x2118)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 22 00 00 00 00 00 00 3E 22 00 00 00 00 00 00

; 520:00 00 00 00 00 00 00 00 (terminator) (IAT)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
A similar amount of empty space is left for future table
expansion. You can look at the full listing which includes
everything.

Before the Hint/Name table which pertains to the symbols, I added
about 64 bytes of space for the dll name and future space for a
few more dlls name strings if needed:
```machinecode
; DLL name table
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
; 5E0: 4B 45 52 4E 45 4C 33 32 (KERNEL32.dll\0)
 4B 45 52 4E 45 4C 33 32 2E 64 6C 6C 00 00 00 00 
```
Remember, this is mapped to `0x21E0`.

### Hint/Name Table
Now the actual list of strings. I happened to look up the exports
for the indices for each symbol, however you don't need to specify
a hint. A binary search is performed on the name anyways.
```machinecode
; 620:8B 01 (Hint) (0x2220)
; 622:45 78 69 74 50 72 6F 63 (ExitProcess\0)
; 62E:08 03 (Hint)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B 01 45 78 69 74 50 72 6F 63 65 73 73 00 08 03
; 630:47 65 74 53 74 64 48 61 6E 64 6C 65 00 (GetStdHandle\0)
; 63E:5A 06 (Hint)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 47 65 74 53 74 64 48 61 6E 64 6C 65 00 00 5A 06
;640:57 72 69 74 65 43 6F 6E 73 6F 6C 65 41 00 (WriteConsoleA\0)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 57 72 69 74 65 43 6F 6E 73 6F 6C 65 41 00 00 00
```
These are tightly packed and not aligned any which way. It's just
the 16-bit (`WORD`) followed by the null-terminated string.
There's no terminating record or anything since these entries are
addressed directly by the ILT. Then after this data, the file is
just padded out to `0x7FF` meaning the total exe size is `0x800`
bytes long (2KB). That's pretty big, but remember, I'm not using
any tricks to shrink the size and I'm also adding plenty of extra
space to grow some of these tables. See the [full
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day2.hex).

### Oof, No Hello Yet?
Well this should run just like the last program since I haven't
changed the actual code yet. And it should at least load and
execute. And if it does, it means I have correctly set up the
imports and the loader is happy with my exe. This is an
underwhelming finish but I think it'll be better to cover the code
in tomorrow's blog. It'll be a good opportunity to detail my
journey into learning how to make sense of the Intel/AMD
documentation on instruction encoding.

Again, here is the [full
listing for day 2](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day2.hex).
