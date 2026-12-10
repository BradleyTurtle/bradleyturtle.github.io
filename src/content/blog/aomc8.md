---
title: 'AoMC x64 Day 8'
description: 'day8'
pubDate: 2026-12-08
tags: ['AoMC', 'coding']
---

### Turtle Mode Engage
So this past few days has been a real kick in the shell. I've been
slowly slogging through it, but it hasn't been easy. I'm still
trying to figure out the best way to manage some of the challenges
around all of the manual address calculation and layout stuff. I
have a few strategies I'd like to try to employ going forward but
it took a few costly mistakes to really underscore the need for
them.

### Cmdline Time
So now it's finally time to parse out the input and output path
arguments or error out if one is missing. In terms of validation
and air-tightness, there really isn't any here. Again, this is
intended as a quick and dirty solution to get me to something that
will help me generate a program that processes my machine-code
source in a more manageable way. As my tooling improves, so too
will the robustness of the programs (hopefully). Now that I'm
storing a 16-bit length prefix for strings, I updated the code to
copy the command line string. Note here that I'm still limiting
the string to 512.

```machinecode
; 2B0:48 8B F8 (mov rdi, rax) str to rdi
; :48 8B D0 (mov rdx, rax) str to rdx
; :33 C0 (xor eax, eax) zero eax to find null byte
; :33 C9 (xor ecx, ecx) clear out counter
; :B5 02 (mov ch, 2)
; :F2 AE (repne scasb) scan till 0 byte or max
; :0F 85 ?? ?? ?? ?? (jne too_long)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8B F8 48 8B D0 33 C0 33 C9 B5 02 F2 AE 0F 85
```
clearing `ecx` and setting `ch` to `2` to limit to scanning up to
512 byte command line strings. And this is the first time I've
shown the usage of a `jcc` instruction, in this case a `jne`. This
version takes a 32 bit displacement. A lot of times I can get away
with an 8-bit displacement, however the region I'm jumping too is
greater than `127` which means an 8-bit can't reach. So in this
case the opcode for `jne disp32` is `0F 85`. This will jump to the
error path which ultimately prints an error message, then the
usage and finally `ExitProcess`. I actually realized this the hard
way. The distance to the address I'm calling `too_long` here is
actually "too far" which is greater than +127 (but less than 255).
I suppose in the moment I had forgotten that displacements are
always (AFAIK) signed. The 8-bit displacement can only reach to 
`-128` or `+127` from the address of the next instruction. So I
had to swap in the `disp32` version.

Now that I had the string scanned, I needed to get the length.
Like last time I resort to bit manipulation to invert the number
since `rcx` starts at the limit then gets incremented:
```machinecode
; 2C4:81 F1 FF 01 00 00 (xor ecx, 1FFh)
; :48 8B F2 (mov rsi, rdx)
; :48 8D 3D ?? ?? ?? ?? (lea rdi, qword ptr [cmdline])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8E 00 00 00 81 F1 FF 01 00 00 48 8B F2 48 8D 3D
```

And now to account for the larger length prefix:
```machinecode
; 2D4:8B C1 (mov eax, ecx)
; :66 AB (stosw)
; :FF C1 (inc ecx)
; :F3 A4 (rep movsb)
; :48 8D 3D ?? ?? ?? ?? (lea rdi, qword ptr [cmdline+2])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 2F 00 00 8B C1 66 AB FF C1 F3 A4 48 8D 3D 3B
```

This may be the first time I've shown the `66` prefix which allows
`stosw` to work as intended with 16 bits. Now I'm ready to ensure
the command line string is loaded with the length and ready to
process:
```machinecode
; 2E3:0F B7 0D ?? ?? ?? ?? (movzx ecx, word ptr [cmdline])
; :FF C1 (inc ecx)
; :E8 ?? ?? ?? ?? (call parse_path) ; eat exe path
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2F 00 00 0F B7 0D 32 2F 00 00 FF C1 E8 2B 00 00
```
Now I'm calling `parse_path` which in this case, the results will
be ignored to eat past the first argument which is the executable
name. After ignoring the first, I call it again, this time the
data should be present in the registers to allow me to store the
path.
```machinecode
; 2F1:E8 ?? ?? ?? ?? (call parse_path) ; try to parse inpath
; :48 8D 15 ?? ?? ?? ?? (lea rdx, qword ptr [inpath])
; :E8 ?? ?? ?? ?? (call store_path)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 E8 26 00 00 00 48 8D 15 0B 2F 00 00 E8 3A 00
```
The setup is that parse_path expects `rdi` to point at the string
remaining, `rcx` the number of bytes remaining and then as output
provides the start of the path in `rsi` and the length in `rax`.
And then store_path takes as input the same registers that
`parse_path` outputs. The paths get stored as 16-bit length
followed by an actual address that points to the offset into the
commandline string. Here's the `.bss` section's layout:
```machinecode

; .bss (RVA 0x4000)
; out_handle dq ?
; 0x4008
; inpath db 10 dup(?) 16bit len prefix with ptr into cmdline
; 0x4012
; outpath db 10 dup(?) 16bit len prefix with ptr into cmdline
; 0x401C
; cmdline db 514 dup(?) 512 byte buf with 16bit len prefix.
; 0x421E
```
One thing to point out is that is that store_path will have carry
flag set on success so the following code will bail out to an
error path if so:
```machinecode
; 302:73 ?? (jnc invalid_args)
; :E8 ?? ?? ?? ?? (call parse_path) ; try to parse outpath
; :48 8D 15 ?? ?? ?? ?? (lea rdx, qword ptr [outpath])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 73 5C E8 13 00 00 00 48 8D 15 02 2F 00 00
```
And then the same handling is applied to the output path data. But
note here that this `jnc` instruction takes an `8-bit`
displacement since it's close enough to the target destination.

### Next Time
I'll save covering the parse/store path code and the simple error
handling for the next post. Because it was at that point where I
learned a hard lesson that I'm still trying to process.
Here's the [full
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day7.hex)
