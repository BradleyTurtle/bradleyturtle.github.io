---
title: 'AoMC x64 Day 5'
description: 'day5'
pubDate: 2026-12-05
tags: ['AoMC', 'coding']
---

### Goals For Today
Today I'd like to begin writing the program that will replace the
need for `findstr` and `certutil` for processing my raw machine
code source files. I'll call this program `trtl`. Right now I've
been using the `.hex` file extension for lack of a better name.
The program's arguments will be simply the input file path and
the output file path.

### Data?
Something I'm going to need is a place to store global data that
doesn't really exist until runtime. The first thing I'm actually
going to store is the standard output file handle for logging back
to the console. In MASM you use the `.data?` section to name your
uninitialized global data members. There's nothing stopping me
from putting everything in initialized data and just initializing
to zero. However, if I know the data isn't initialized to some
non-zero value, there's no point in taking up all that extra space
in the executable. Un-initalized data is allocated and zeroed out
when the program gets loaded. As far as the [PE
Format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#optional-header-standard-fields-image-only)
is concerned, this section is referred to as `.bss`, so that's
what I'll call it. 

There's a field for `SizeOfUninitializedData` in the optional
header. This is the header that is, you know, required (for image
files):

```machinecode
; 60:00 04 00 00 (SizeOfInitializedData)
; :00 10 00 00 (SizeOfUninitializedData) < NEW
; :00 10 00 00 (AddressOfEntryPoint)
; :00 10 00 00 (BaseOfCode)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 04 00 00 00 10 00 00 00 10 00 00 00 10 00 00
```
I'm choosing 4KB here (`0x1000`) because that's the size for the
VM Page anyways and I'll need the space for some scratch buffers
and other things down the line.

I also need to set up the section header and update the number of
sections.
```machinecode
; == PE Signature and IMAGE_FILE_HEADER ==
; 40:50 45 00 00 (PE00 signature)
; :64 86 (Machine x86_64)
; :03 00 (NumberOfSections) < NEW 2 -> 3
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 50 45 00 00 64 86 03 00 00 00 00 00 00 00 00 00
```

The new section butts right up against the Characteristics
field from the last section:
```machinecode
; 194: 40 00 00 C0 (Characteristics)
; == Section Header 3 ==
; .bss
; 198: 2E 62 73 73 00 00 00 00 (Name)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 40 00 00 C0 2E 62 73 73 00 00 00 00
; 1A0: 00 10 00 00 (VirtualSize)
; 1A4: 00 30 00 00 (VirtualAddress)
; Note: A BSS section has no raw data!
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 10 00 00 00 30 00 00 00 00 00 00 00 00 00 00
; 1BC: 80 00 00 C0 (Characterisitics)
 00 00 00 00 00 00 00 00 00 00 00 00 80 00 00 C0
```
So now I have a section that doesn't exist in the file but will
exist when the program loads. The loader will allocate 4KB of
space starting at RVA 0x3000 just after the end of the `.idata`
section. The characteristics used are:
`IMAGE_SCN_CNT_UNINITIALIZED_DATA (0x80)` to mark it as
uninitialized,
`IMAGE_SCN_MEM_READ (0x40000000)` for read and
`IMAGE_SCN_MEM_WRITE (0x80000000)` for write.
It's up to me to decide how to use this memory.

### Storing Some Data
At this point I was able to test the program. It loads
successfully and prints "Hello, Turtle!", so I have confidence
that the bss section is set up properly. As I mentioned earlier,
I'd like to store the result of `GetStdHandle` for the standard
output handle so that I can reuse it. That's the first thing the
program will set up so that I can print out any error messages or
to assist debugging. Here's the first little bit of the new
program:
```machinecode
; == .text Section ==
; 200:48 83 EC 28 (sub rsp, 28h)
; :B9 F5 FF FF FF (mov ecx, F5 FF FF FF)  STD_OUTPUT_HANDLE
; :FF 15 01 11 00 00 (call qword ptr [rip + ????]) GetStdHandle 
; :48 89 05 EA 1F 00 00 (mov [rip + ????], rax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF FF 15 01 11 00 00 48 
 89 05 EA 1F 00 00 00 00 00 00 00 00 00 00 00 00
```

The new thing to take note of is the encoding of `mov [rip+????],
rax` that begins at `0x20F`. This has the opcode recipe of 89 /r
which is the encoding for `MOV reg/mem64, reg64`. And I needed to
address the 64-bit register, `rax` so I needed `REX.W` (`0x48`).
For RIP-relative addressing, I need mod `00` and `r/m` `101` so my
`ModR/M` byte is `00 000 101 -> 0000 0101 -> 0x05`. The `reg`
field is zero since that's the number for `rax` here. Now I just
needed to figure out the `disp32` so the `rip` after this
instruction will be at RVA `0x1016` and since this is the first
data member I'll be using in `.bss`, it'll start at RVA `0x3000`
and take up 8 bytes there. note: I'll need to keep track of that
in comments since the actual bytes don't exist in the raw data! So
`0x3000 - 0x1016 = 0x1FEA`. So putting it together with the base
opcode in the right spot yields: `48 89 05 EA 1F 00 00`.


### Writing a Procedure
The next thing I'd like to add is a procedure for printing that
simplifies things a tad. `WriteConsoleA` takes 5 parameters and
ideally my print procedure can take just one. For that to work, I
need to know how long the string I'm printing is since that's a
required part of `WriteConsoleA`. For this current iteration, I'm
just going to use an 8-bit length prefix for strings. So when I
store a string, the very first byte will represent the length of
the string. That means I can only have strings up to 255 chars
long. That's fine for my intended use. This is what I'm thinking
it would look like in assembly:
```asm
print:
    sub     rsp, 28h            ; shadow store
    movzx   r8d, byte ptr [rcx] ; first byte is len
    lea     rdx, [rcx+1]        ; Skip the len to get str
; now I need the handle in the first arg
    mov     rcx, qword ptr [rip+????]   ; the handle ptr
    xor     r9d, r9d            ; ignore bytes written
    mov     qword ptr [rsp+20h], r9
call [rip + ????]               ; disp32 to WriteConsoleA 

    add     rsp, 28h
ret
```
So all I would need to do is call this with an 8-bit length
prefixed string's address in `rcx` and it should print to the
console. 

There are a couple of new instruction flavors to encode here!
```machinecode
; 280:48 83 EC 28      (sub rsp, 28h)
; :44 0F B6 01          (movzx r8d, byte ptr [rcx])
; :48 8D 51 01           (lea rdx, [rcx+1])
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [rip+????])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 44 0F B6 01 48 8D 51 01 48 8B 0D ??

; 293:45 33 C9         (xor r9d, r9d)
; :4C 89 4C 24 20       (mov qword ptr [rsp+20h], r9)
; :FF 15 ?? ?? ?? ??    (call qword ptr [rip+????])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 ?? ?? ?? 45 33 C9 4C 89 4C 24 20 FF 15 ?? ?? ??

; 2A1:48 83 C4 28          (add rsp, 28h)
; :C3                   (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 ?? 48 83 C4 28 C3 00 00 00 00 00 00 00 00 00 00
```

The first thing is that I'm opting to put this procedure down at
RVA `0x1080`. This should hopefully leave enough room for the
entry point. On that note, I'm also leaving the displacements
unresolved for now. I'm going to test the procedure soon, but I
figured I'd leave them unfilled until I'm ready. 

The first instruction above that is new is the `movzx r8d, byte
ptr [rcx]` instruction. Let me break down my thought process. Does
it need a `REX`? Yes. I need the `REX.R` to access `r8d`. What's
the opcode recipe for `movzx reg32, reg/mem8`? Looked it up: `0F
B6 /r`. I'll definitely need a `ModR/M` byte. What addressing mode
do I need? I just need register-indirect which is `mod` bits `00`.
What should the `reg` bits be? The `/r` tells me that's the
register arg so the bits are `000` since it's `r8d`. What about
`r/m`? The indirect register operand is `[rcx]` which is
register `1` so bits `001`. So putting it together, `44` for
`REX.R`, `0F B6` for the opcode and then just `01` for the
`ModR/M` byte--hence `44 0F B6 01`.

And this instruction is fetching the 8-bit size stored at the
address stored in `rcx`, by the way. That's why it's getting put
into `r8d`--since the string length is the 3rd parameter to the
function.

The next one is `lea rdx, [rcx+1]` which I'm using to get the
address of the string bytes after the size byte. I used `lea` to
load the string on Day 3, but that time I used RIP-relative
addressing. This time it's register-indirect with 8-bit
displacement. Here's the encoded instruction again for reference
before I break it down: `48 8D 51 01`. So first off, it's dealing
with 64-bit registers so I need `REX.W`. Looking at it I don't
need to extend any other fields, so it's `48`. `lea` is `8D /r` so
the next byte is `8D`. Now the `ModR/M` byte needs register
indirect with `disp8`. The [Table 1-4 in AMD ADM Vol.
3](https://docs.amd.com/v/u/en-US/24594_3.39_APM_Vol3) shows that
it should be bits `01` and then the `reg` is `rdx` which gives the
bits `010` and then `r/m` should be `rcx` which is `001` in
binary. So `0101 0001` which is `51` in hex. Then the `disp8` byte
is just `01`.

The last one that might be new is the `mov rcx, qword ptr
[rip+????]` which encoded to `48 8B 0D ?? ?? ?? ??`. So `48`
should be obvious at this point. All I needed was 64-bit
registers. And `8B` is the opcode I've used before for this sort
of `mov` spelling. It's `8B /r` for `mov reg64, reg/mem64`. So
then the `ModR/M` byte needs RIP-relative addressing with `disp32`
which means `mod=00` and `r/m=101` so that means `0000 1101` or
`0D` in hex. Then the `disp32` follows.

### Testing It Out
Now I'd like to test out calling the procedure. So first I need to
add the length byte to the string:
```machinecode
; 300:48 65 6C 6C 6F 2C 20 54 75 72 74 6C 65 21 00
; "Hello, Turtle!\0" (RVA 1100)
 0E 48 65 6C 6C 6F 2C 20 54 75 72 74 6C 65 21 00
```
`0E` is 14 which is the length of the string. Now I need to load
the address into `rcx` before calling the new procedure. At this
point I'll resolve the addresses starting from the new code. I'll
start from the beginning. 
```machinecode
; 200:48 83 EC 28 (sub rsp, 28h)
; :B9 F5 FF FF FF (mov ecx, F5 FF FF FF)  STD_OUTPUT_HANDLE
; :FF 15 01 11 00 00 (call qword ptr [rip + 01101h]) GetStdHandle 
; :48 89 05 EA 1F 00 00 (mov [rip + 01FEAh], rax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF FF 15 01 11 00 00 48 

; 216: 48 8D 0D E3 00 00 00 (lea rcx, [rip+0E3h])
; :E8 5D 00 00 00 (call [rip+05Ch])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 89 05 EA 1F 00 00 48 8D 0D E3 00 00 00 E8 5F 00
```

So the first row of bytes is the same as before. The RIP-relative
mov to store the `HANDLE` starts on the last byte of the first row
and just stores the 8 bytes into the first 8 bytes of the `.bss`
section at RVA `0x3000`. Then the next bit is loading the newly
length prefixed string's address into `rcx` before calling the
procedure I just added at RVA `0x1080`. One important thing to
note here is that since this isn't an indirect `call`, I needed a
different opcode here: `E8` followed by the direct `disp32`. The
displacement is small since the procedure is just down at RVA
`0x1080`.

The last row just restores the stack and does a ret to exit
gracefully:
```machinecode
; 222:48 83 C4 28       (add rsp, 28h)
; :C3                   (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 48 83 C4 28 C3 00 00 00 00 00 00 00 00 00
```

### Wrap Up
So unfortunately this is nothing new as far as the program's
functionality is concerned. But internally, I've set up the `.bss`
section and demonstrated its usage. In addition to that, I've
demonstrated how to set up and call a procedure. This procedure
will come in handy for debugging and printing errors later on. In
the next post, I'll import a function that reads the command line
arguments and implement the necessary path parsing to get up and
running.

Here's the [full
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day5.hex)
