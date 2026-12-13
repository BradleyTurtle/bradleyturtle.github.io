---
title: 'AoMC x64 Day 11'
description: 'day11'
pubDate: 2026-12-11
tags: ['AoMC', 'coding']
---

### Reading Input
At this point, the happy path of the program should be working.
The first argument is ready to be interpreted as the input file
path. I just need to add the appropriate functions to the import
table and start calling them. Another housekeeping thing I think
I'm going to bite the bullet on now and get done is that I need to
increase the raw size of the `.text` section. So to extend the
`.text` section I pasted two empty 256 byte pages of data into the
file at the end of the `.text` section. Then I had to update a few
fields in the PE header and whatnot. I adjusted `SizeOfCode` to
`400h` and then in the `.text` section header I increased
`SizeOfRawData` to `400h`. Then the subsequent sections'
`PointerToRawData` all got increased by `200h` as well. That
seemed to be all I needed to do--everything else depends on the
virtual addresses which didn't change. Remember that the virtual
alignment is `1000h` so I'm only using about 1/4 of the available
space. I also went ahead and added `CreateFileA` and `ReadFile` to
the `.idata` section.

And here are some error strings I'll need.
```machinecode
; 864:1C 00 (str len) (RVA 0x3064)
; ERROR: Failed to open file: \0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 21 0D 0A 00 1C 00 45 52 52 4F 52 3A 20 46 61 69 
 6C 65 64 20 74 6F 20 6F 70 65 6E 20 66 69 6C 65 
; 883:1C 00 (str len) (RVA 0x3083)
; ERROR: Failed to read file: \0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3A 20 00 1C 00 45 52 52 4F 52 3A 20 46 61 69 6C 
 65 64 20 74 6F 20 72 65 61 64 20 66 69 6C 65 3A 
 20 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
I also modified the print procedure to check `r15b`, if non-zero,
it'll `mov` the data after the 16-bit length prefix. This allows
me to print a string "view" (size + ptr) instead of a string 
(size + str bytes):
```machinecode
; print: < RVA (0x1070)
; 270:48 83 EC 28 (sub rsp, 28h)
; :44 0F B7 01 (movzx r8d, word ptr [rcx])
; :48 8D 51 02 (lea rdx, [rcx+2])
; :45 84 FF (test r15b, r15b)
; :74 ?? (jz @f)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 44 0F B7 01 48 8D 51 02 45 84 C9 74 

; 281:48 8B 51 02 (mov rdx, [rcx+2]) 
; @@:
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [out_handle])
; :45 33 C9 (xor r9d, r9d)
; :4C 89 4C 24 20 (mov qword ptr [rsp+20h], r9)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 04 48 8B 51 02 48 8B 0D 74 2F 00 00 45 33 C9 4C 
; 294:FF 15 ?? ?? ?? ?? (call qword ptr [WriteConsoleA])
; :48 83 C4 28 (add rsp, 28h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 89 4C 24 20 FF 15 7E 10 00 00 48 83 C4 28 C3 00
```
In the assembly here the `@f` and `@@` are MASM symbols. `@f` will
jump ahead to the closest `@@:` label. Alternatively `@b` can be
used to jump backwards to the closest previous `@@:` label. 

The code to call these two functions isn't super interesting and
by no means is this implementation robust, but it'll get the job
done for now. The first thing to do is call `CreateFileA` which is
the ANSI version of the API that can be used to create and open
files depending on the parameters passed:
```machinecode
;parse_input: < RVA (0x1190)
; 390:48 83 EC 38 (sub rsp, 38h)
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [inpath + 2])
; disp: 400A - 119B = 2E6F
; :BA 00 00 00 80 (mov edx, 80000000h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 38 48 8B 0D 6F 2E 00 00 BA 00 00 00 80 
```
For the first param, I'm loading the pointer portion of the
`inpath` view. And for the second param, I'm passing the constant
for `GENERIC_READ` since this is the input file. Also I started
putting the address calculation in the comments to try to keep
things easier to manage if I need to rework the code.

```machinecode
; 3A0:41 B8 01 00 00 00 (mov r8d, 01h)
; :45 33 C9 (xor r9d, r9d)
; :C7 44 24 20 03 00 00 00 (mov dword ptr [rsp+20h], 03h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 41 B8 01 00 00 00 45 33 C9 C7 44 24 20 03 00 00 
```
`r8d` defines the share mode which I'm just using the constant for
`FILE_SHARE_READ`. `r9d` isn't required for this usage. The fifth
param is the `dwCreationDisposition` which this time is
`OPEN_EXISTING` which is `3`.

```machinecode
; 3B1:C7 44 24 28 80 00 00 00 (mov dword ptr [rsp+28h], 80h)
; :4C 89 4C 24 30 (mov qword ptr [rsp+30h], r9)
; FF 15 ?? ?? ?? ?? (call CreateFileA)
; disp: 2128 - 11C4 = 0F64
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 C7 44 24 28 80 00 00 00 4C 89 4C 24 30 FF 15 
```
The next param is for file attributes for which I didn't need
anything special, so the constant `FILE_ATTRIBUTE_NORMAL` (`80`)
was chosen. And I set the last slot to `null` and called the
function.

```machinecode
; 3C4:48 83 F8 FF (cmp rax, 0FFh)
; :74 ?? (je open_error) (1200)
; 1200 - 11CA = 36
; :48 89 C1 (mov rcx, rax)
; :48 8D 15 ?? ?? ?? ?? (lea rdx, read_buf) (4222)
; disp: 4222 - 11D4 = 304E 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 64 0F 00 00 48 83 F8 FF 74 36 48 89 C1 48 8D 15
```
On failure, this will return the invalid handle constant which is
`-1`. This code checks for that and just prints the generic
message and the input file name before exiting. If control doesn't
jump, then the program proceeds to set up for the `ReadFile` call.
I move the handle to `rcx` for the first param. One thing I didn't
mention was what I'm calling the `read_buf`. I decided to dedicate
16MB of `.bss` to the input buffer and added a check to bail out
if the file is larger than that (for now). Here's the map of
`.bss` as it stands:
```machinecode
; .bss (RVA 0x4000)
; out_handle dq ?
; 0x4008
; inpath db 0Ah dup(?) 16bit len prefix with ptr into cmdline
; 0x4012
; outpath db 0Ah dup(?) 16bit len prefix with ptr into cmdline
; 0x401C
; cmdline db 202h dup(?) 512 byte buf with 16bit len prefix.
; 0x421E
; buf_used dd ? 
; 0x4222
; read_buf db 100000h dup(?) 1MB buffer
; 0x104222
```

I just had to increase the `SizeOfImage` in the optional header
and the `VirtualSize` in the `.bss` section header.

```machinecode
; 3D4:41 B8 00 00 10 00 (mov r8d, 01000000h)  
; :45 33 C9 (xor r9d, r9d)
; :4C 89 4C 24 20 (mov qword ptr [rsp+20h], r9)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 4E 30 00 00 41 B8 00 00 00 01 45 33 C9 4C 89 4C 
```

One million hex bytes is 16MB. I set up the fourth param to
`null`--it isn't needed. And then:

```machinecode
; 3E2:4C 8D 0D ?? ?? ?? ?? (lea r9, buf_used) (421E)
; disp: 421E - 11E9 = 3035
; :FF 15 ?? ?? ?? ?? (call ReadFile)
; disp: 2130 - 11EF = F41
; :48 85 C0 (test rax, rax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 24 20 4C 8D 0D 35 30 00 00 FF 15 41 0F 00 00 48 
```

The fourth param is a pointer to a `DWORD` for the number of bytes
that get read. After calling the API I'm checking for a zero
return:

```machinecode
; 3F2:74 ?? (jz read_error) (1230)
; disp: 1230 - 11F4 = 3C
; :8B 0D ?? ?? ?? ?? (mov ecx, dword ptr [buf_used])
; disp: 421E - 11FA = 3024
; :EB ?? (jmp parse_input2)
; disp: 1260 - 11FC = 64
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 85 C0 74 3C 8B 0D 24 30 00 00 EB 64 00 00 00 00
```

This is where I kind of messed up and decided to do a bit of a
patch up job instead of shifting a bunch of code and addresses.
Here I load back the `buf_used` number and then jump off to the
patch which skips over the error handling code. 
```machinecode
; open_error:
; 400: 48 8D 0D ?? ?? ?? ?? (lea rcx, s_open_err) (3064)
; disp: 3064 - 1207 = 1E5D 
; :E8 ?? ?? ?? ?? (call print) (1070)
; disp: 1070 - 120C = FFFFFE64
; :48 8D 0D ?? ?? ?? ?? (lea rcx, inpath) (4008)
; disp: 4008 - 1213 = 2DF5
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 0D 5D 1E 00 00 E8 64 FE FF FF 48 8D 0D F5

; 413:41 FF C7 (inc r15d)
; :E8 ?? ?? ?? ?? (call print) (1070)
; disp: 1070 - 121B = FFFFFE55
; :B9 02 00 00 00 (mov ecx, 2)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2D 00 00 41 FF C7 E8 55 FE FF FF B9 02 00 00 00

; 420:FF 15 ?? ?? ?? ?? (call ExitProcess) (2108)
; disp: 2108 - 1226 = EE2
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF 15 E2 0E 00 00 00 00 00 00 00 00 00 00 00 00
```

I'm going to skip over the other handling code here since it's
repetitive, in fact, a bit too repetitive but I'm going to live
with it since it's straightforward.

And then lastly:
```machinecode
; parse_input2:
; 460:
; :90 90 90 (nop nop nop)
; :81 F9 00 00 00 01 (cmp ecx, 1000000h)
; :73 ?? (jae size_error) (1270)
; :48 83 C4 38 (add rsp, 38h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 90 90 90 81 F9 00 00 00 01 73 05 48 83 C4 38 C3 
```
I threw these `nop` instructions here temporarily but figured I'd
leave them to show a new encoding. This is where I was naively
trying to `mov` the `r9` contents but realized it had gotten
clobbered by the callee which should be expected for all volatile
registers as per the ABI. The `size_error` follows the same
pattern as the `open_error` and `read_error` code. If the file is
greater than 16MB, I'm just erring for now.

And this is the code from the entry point that calls the new input
parsing code:

```machinecode
; 216:E8 ?? ?? ?? ?? (call parse_cmd)
; :E8 ?? ?? ?? ?? (call parse_input) (1190)
; disp: 1190 - 1020 = 170
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 89 05 EA 2F 00 00 E8 8B 00 00 00 E8 70 01 00 00
```

### Final Thoughts
So this time I feel like things were easier. There was a decent
amount of code added. I made some pretty big changes to other
sections and tied it all together. I started out pretty strong,
leaving decent padding after each little section of code but
forgot to do so for the error sections. The hot patch actually
isn't entirely a waste either since the earlier code needed to be
with 8-bit jumping distance (ideally) with the error handling
code and I'm going to need to write the actual parsing code next.
Anyways, here's the [full listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day11.hex).
