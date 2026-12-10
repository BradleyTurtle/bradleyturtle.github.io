---
title: 'AoMC x64 Day 7'
description: 'day7'
pubDate: 2026-12-07
tags: ['AoMC', 'coding']
---

### Data Cleanup
So the first thing I did was to get rid of the string that I put
in the middle of the `.text` section. This served me well for
testing things out, but it was no longer needed. And I figured
while I was at it, I'd set up a proper read only data section for
strings that actually pertain to the program.

### Adding a New Section
So I went along thinking I could just add a section after the
`.bss` section to avoid having to shift stuff down. That was not
the case. Or at least I'm pretty sure it wasn't. It seems like the
order that the sections are declared in the section header table
is the order that they must physically appear in the file. Or I
think it's that the Virtual Address of each section must be
greater than the previous that I actually ran up against. Either
way, I swapped the new `.data` section in to where the `.bss`
section was. So the `.bss` addresses are all now starting from
`0x4000` and the new section begins at `0x3000`.

```machinecode
; == Section Header 3 ==
; .data
; 198: 2E 64 61 74 61 00 00 00 (.data)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 40 00 00 C0 2E 64 61 74 61 00 00 00
; 1A0:00 10 00 00 (VirtualSize)
; :00 40 00 00 (VirtualAddress)
; :00 02 00 00 (SizeOfRawData)
; :00 08 00 00 (PointerToRawData)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 10 00 00 00 30 00 00 00 02 00 00 00 08 00 00 
; 1BC: 40 00 00 40 (Characteristics) read | init
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 00 00 00 00 00 00 00 00 40 00 00 40 

; == Section Header 4 ==
; .bss
; 1C0: 2E 62 73 73 00 00 00 00 (Name)
; :00 10 00 00 (VirtualSize)
; :00 30 00 00 (VirtualAddress)
; Note: A BSS section has no raw data!
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 62 73 73 00 00 00 00 00 10 00 00 00 40 00 00
; Empty raw data fields and reloc/lineno ptrs
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
; 1E4: 80 00 00 C0 (Characterisitics) read | write | uninit
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 00 00 80 00 00 C0 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```

So the new section has the read and initialized data
characteristic. I also had to remember to update the
`NumberOfSections` and `SizeOfInitializedData`. The `SizeOfImage`
field also had to be updated to accommodate the new section.

### Better Strings
I just decided to switch my length prefix strings to have a 16 bit
length prefix instead of 8 which was too limiting. I intend to use
this layout for all the strings at least for now. I updated the
print procedure to account for this:
```machinecode
; print: < RVA (0x1080)
; 280:48 83 EC 28 (sub rsp, 28h)
; :44 0F B7 01 (movzx r8d, word ptr [rcx])
; :48 8D 51 02 (lea rdx, [rcx+2])
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [out_handle])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 44 0F B7 01 48 8D 51 02 48 8B 0D 6D
```

### Defining Constant Strings
So in the new `.data` section, I defined some length prefixed
strings for usage info and a few error strings for now:
```machinecode
; .data section
; 800: 26 00 (str len) (RVA 0x3000)
; Usage: trtl in\path.hex out\path.exe\r\n\0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 26 00 55 73 61 67 65 3A 20 74 72 74 6C 20 69 6E

;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 5C 70 61 74 68 2E 68 65 78 20 6F 75 74 5C 70 61

; 829:1F 00 (str len) (RVA 0x3029)
; ERROR: Command line too long!\r\n\0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 74 68 2E 65 78 65 0D 0A 00 1F 00 45 52 52 4F 52
; 830
 3A 20 43 6F 6D 6D 61 6E 64 20 6C 69 6E 65 20 74
; 84B:16 00 (str len) (RVA 0x304B)
; ERROR: Invalid args!\r\n\0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 6F 6F 20 6C 6F 6E 67 21 0D 0A 00 16 00 45 52 52
 4F 52 3A 20 49 6E 76 61 6C 69 64 20 61 72 67 73
; 860:
 21 0D 0A 00 00 00 00 00 00 00 00 00 00 00 00 00
```

### Last Bit of Cleanup
I also cleaned up the call to print the "Hello, Turtle!" string.
And in the next post I'll go over the changes I made to handle the
command line argument handling.

Here's [the
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/2ff431df8ead9e41a1bc6e58ea6431ac1804bdc3/aomc/day7.hex)
To be honest it's a little bit of a mess as I started beginning
planning some stuff for the next day but the data section should
all be there and intact.
