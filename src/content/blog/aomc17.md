---
title: 'AoMC x64 Day 17'
description: 'day17'
pubDate: 2026-12-17
tags: ['AoMC', 'coding']
---

### Today's Plan 
In this post I'm going to decide on the approach I need to take to
achieve the end result and then figure out the format for the data
I'll need to keep track of. Parsing labels seems like the right
first step since pretty much all of the other directives depend on
them.

### Update
Well I'm rewriting this on the 25th of December. Life happened and
it was difficult to find time to focus on this. However, in true
turtle fashion, I'm still slowly working through it. I've
implemented label parsing and a few of the necessary routines to
support that including allowing for different syntax error
messages. Along the way I used the space in the comments to get a
feel for the new syntax and decided on some changes.

The label syntax looks like:
```
#label
```

As I spent more time thinking about how the whole system would
work, I came to the realization that there are two distinct styles
of directive. One type of directive I think of as being "virtual"
in that it does not result in actual bytes on disk, the other type
is a "real" directive that does result in bytes. The new syntax
for what I'm calling byte spans will look like this:
```
[F0 00 BA BE]
```
Real directives are only valid within a byte span and the
opposite is true for virtual.
```
[EB ->> label] ; disp32 to label
[72 -> label2] ; disp8 to label
[EB ->>|4| label F0 00 AA BB] ; disp32 to label + 4 byte offset  
```
This is the new syntax for displacements. The optional offset can
be `|1|`, `|2|` or `|4|` for now. Since I don't believe 64 bit
immediate values exist for instructions that take displacements.

And instead of `@map(xxx, yyy)` I'm going to split this into:
`@real(xxx)` and `@virt(yyy)` And optionally this will add a
constant to the real and virt addresses: `@real(+xxx)` and
`@virt(+yyy)`. So this `@reserve(4)` is now `@virt(+4)`

### The Data Format
Here's what I decided on for the data format, it's up to me to
stick to these offsets when addressing the data. The interesting
bit is that I'm starting to change the comments to reflect the new
`TML` (Turtle Machine Language) syntax. Note that the `SYMBOL`
comment isn't really a syntax I've thought much about but just
describes the layout that I've landed on for now:

```machinecode
; #bss 
; @virt(4000)
;;;;;;;;;;;;;;;;
; TYPES
;;;;;;;;;;;;;;;;
;; SYMBOL
;; +00 ty byte ?
;; +01 file_addr dword ?
;; +05 virt_addr dword ?
;; +09 ident0_len byte
;; +0A ident0 byte 20h dup(?)
;; +[2A] ident1_len byte
;; +[2B] ident1 byte 20h dup(?)
;; +[4B]
; Note: for sizing static buffers, the size should be n * 4Bh
;;;;;;;;;;;;;;;;

; #out_handle ; stdout handle for printing
; 0x4000
; @virt(+08)

; 0x4008
; #inpath ; 16bit len prefix with ptr into cmdline
; @virt(+0A)

; 0x4012
; #outpath ; 16bit len prefix with ptr into cmdline
; @virt(+0A)

; 0x401C
; #cmdline
; @virt(+0202) ; 512 byte buf with 16bit len prefix.

; 0x421E
; #buf_used ; to track read/write actual bytes written/read
; @virt(+04)

; 0x4222
; #read_buf
; @virt(+01000000) ; 16MB input buffer

; 0x01004222
; #u32tos_buf ; buffer for int to str conversion routine
; @virt(+0B)

; 0x0100422D
; #write_buf
; @virt(+800000) ; 8 MB output buffer

; 0x0180422D
; @virt(+02) ; padding up to 16 byte boundary just cuz
; TODO: Ideally I would have aligned things nicer above but
; too lazy to re-layout stuff and it's not that big a big deal.

; 0x01804230
; #real_addr ; cursor to track the raw file address
; @virt(+04)

; 0x01804234
; #virt_addr ; cursor to track the virtual address
; @virt(+04)

; 0x01804238
; #symbols_len ; the 16-bit length of the symbols list 
; @virt(+02)

; 0x0180423A
; #symbols ; the list to hold up to 8192 (2000h) symbols
; @virt(+096000) ; 2000h * 4Bh = 096000h 

; 0x0189A23A
; #fixups_len
; @virt(+02)

; 0x0189A23C
; #fixups ; the list to hold up to 8192 (2000h)
; @virt(+096000) ; Same deal here...

; 0x0193023C
; @virt(+04)

; 0x01930240
; #syntax_err_str
; @virt(+8)

; 0x01930248
```

### Updating Headers
Before I tackle parsing and recording the label symbols, I need to
remember to update the section headers and PE info to make sure I
have enough space in the `.bss` section:
```machinecode
; == Section Header 4 ==
; .bss
; 1C0: 2E 62 73 73 00 00 00 00 (Name)
; rounded to nearest 0x1000:
; 01930248h - 4000h = 192C248h -> 0192D000h
; :00 D0 92 01 (VirtualSize)
; :00 40 00 00 (VirtualAddress)
; Note: A BSS section has no raw data!
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 62 73 73 00 00 00 00 00 D0 92 01 00 40 00 00
```
I also had to grow the `.text` section by another `200h`:
```machinecode
; 150: 00 10 00 00 (VirtualSize)
; :00 10 00 00 (VirtualAddress)
; :00 08 00 00 (SizeOfRawData)
; :00 02 00 00 (PointerToRawData)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 10 00 00 00 10 00 00 00 08 00 00 00 02 00 00 
```
The `PointerToRawData` for each subsequent section also had to get
nudged by `200h` to accommodate. And the `SizeOfImage` needed to
also be updated to account for the new section sizes.

```machinecode
; 4000h + 0192D000h = 01931000h
; 90:00 10 93 01 (SizeOfImage)
; :00 02 00 00 (SizeOfHeaders)
; 9C:03 00 (Subsystem: CUI)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 10 93 01 00 02 00 00 00 00 00 00 03 00 00 00
```

And the `SizeOfUninitializedData` as well. This should match the
`.bss` size, but the loader doesn't seem to care what this is set
to from what I can tell.
```machinecode
; 60:00 06 00 00 (SizeOfInitializedData)
; :00 D0 92 01 (SizeOfUninitializedData) 
; :00 10 00 00 (AddressOfEntryPoint)
; :00 10 00 00 (BaseOfCode)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 06 00 00 00 D0 92 01 00 10 00 00 00 10 00 00
```

### Parsing Labels 
One thing to mention right out of the gate is that I am having to
patch in the new code into the existing parsing loop. There are
several new pieces of syntax that I'll ultimately need to support,
and that'll require some space in the executable. Unfortunately
past me, did present me dirty and forgot to put liberal padding at
various points. To be honest, I'm more okay with patching now.
Once I've implemented support for all the syntax I'm planning on,
refactoring this code will be much more straightforward.
Essentially I'll splice the patches in line as simply as cut and
paste. If I were to rework it now, I'd have to recalculate a ton
of displacements.

Here's the code that jumps to the patch now. I swapped this for
the call to `parse_hex` which the patch now takes care of before
returning to where it started:
```machinecode
; 4C1: 74 F7 (je next_char)
; :3C 0D (cmp al, 0Dh)
; :74 F3 (je next_char)
; :3C 0A (cmp al, 0Ah)
; :74 E4 (je next_line)
; :3C 3B (cmp al, 3Bh)
; :74 DB (je eat_comment)
; :E9 ?? ?? ?? ?? (jmp parser_patch1_out) (1470)
; 			disp:1470 - 12D4 = 019C 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 09 74 F7 3C 0D 74 F3 3C 0A 74 E4 3C 3B 74 DB E9

; parser_patch1_in:
; 4D4: 72 ?? (jc syntax_err) (1340)
;			disp:1340 - 12D6 = 6A
; :AA (stosb)
; :EB ?? (jmp next_char) (12BA)
;			disp: 12BA - 12D9 = E1
; done: (RVA 0x12D9)
; :48 83 C4 38 (add rsp, 38h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 9C 01 00 00 72 6A AA EB E1 48 83 C4 38 C3 00 00
```
The comments here still use the old syntax. This just jumps out to
the patch point and then back in to handle the byte insertion or
invalid byte errors. I changed what I call the code that points
out the syntax error to just `syntax_err` and am swapping the
error string out depending on the reason for the failure:
```machinecode
; 591:E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 1396 = FFFFFCDA
; :48 8B 0D ?? ?? ?? ?? (mov rcx, [syntax_err_str]) (30B7)
;			disp: 01930240 - 139D = 0192EEA3 
; :E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 13A2 = FFFFFCCE
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 E8 DA FC FF FF 48 8B 0D A3 EE 92 01 E8 CE FC
```
This just reads a pointer I'm calling `syntax_err_str` which gets
set based on the error case. I'm defaulting it to the original
string here:
```machinecode
; 216:E8 ?? ?? ?? ?? (call parse_cmd)
; [48 8D 05 ->> s_unexpected_err] ; lea rax, s_unexpected_err
;				disp: 30B7 - 1022 = 2095
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 89 05 EA 2F 00 00 E8 8B 00 00 00 48 8D 05 95 20
```

For the new code, I've started to use some of the new syntax in the
comments to get a feel for it. 
```machinecode
; #parser_patch1_out
; +670, 1470
; [3C 23] 						; cmp al, 23h
; [75 -> pp1_not_label] 		; jne pp1_not_label
; 			disp: 1497 - 1474 = 23
; [E8 ->> parse_label] 			; call parse_label
;			disp: 1500 - 1479 = 87
; [E8 ->> parse_ending]			; call parse_ending
;			disp: 1580 - 147E = 102
; [0F 83 ->> pi_next_line]		; jnc next_line
;			disp: 12AF - 1484 = FFFFFE2B
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3C 23 75 23 E8 87 00 00 00 E8 02 01 00 00 0F 83
```
So I noted the real and virt address down here in an adhoc syntax
as in the `+670, 1470` here. This is still necessary to make it
easier for me to manually calculate all of the displacements which
I still do below each line with the `disp:...` stuff. In the above
code, I'm checking if the character in `al` is `23h` which is the
`#` character. I jump over the proceeding code if it isn't. Then
I'm calling `parse_label` and `parse_ending` which are new
routines. The last bit is checking the carry flag which gets set
by `parser_ending` if the ending is invalid, if not, it'll jump
back to the initial `parse_input` code that advances to the next
line. This is the error handling code that follows:
```machinecode
; +684, 1484
; [48 8D 05 ->> s_invalid_end] 	; lea rax, s_invalid_end
;			disp: 3160 - 148B = 1CD5
; [48 89 05 ->> syntax_err_str] ; mov [syntax_err_str], rax
;			disp: 01930240 - 1492 = 0192EDAE
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2B FE FF FF 48 8D 05 D5 1C 00 00 48 89 05 AE ED
```
Above I loaded up the string to indicate an invalid line ending
and set the pointer variable in `bss`. 
```machinecode
; +692, 1492
; [E9 ->> syntax_err] 			; jmp syntax_err
;			disp: 1340 - 1497 = FFFFFEA9
;
; #pp1_not_label ; RVA 1497
; [E8 ->> parse_hex] 			; call parse_hex
;			disp: 12E0 - 149C = FFFFFE44
; [FF 05 ->> real_addr]			; inc [real_addr]
;			disp: 01804230 - 14A2 = 01802D8E
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 92 01 E9 A9 FE FF FF E8 44 FE FF FF FF 05 8E 2D

; +6A2, 14A2
; [FF 05 ->> virt_addr]			; inc [virt_addr]
;			disp: 01804234 - 14A8 = 01802D93
; [E9 ->> parser_patch1_in] 	; jmp parser_patch1_in
;			disp: 12D4 - 14AD = FFFFFE27
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 80 01 FF 05 93 2D 80 01 E9 27 FE FF FF 00 00 00
```
The non-label executes the `parse_hex` code and jumps back to the
patch point that checks the carry flag and handles that error if
necessary. After that I am incrementing the `real_addr` and
`virt_addr` variables unconditionally. If the `parse_hex` fails,
so be it--the addrs are irrelevant since it just bails. Then I'm
jumping back to the patch point. Note that `inc` does not affect
the carry flags even on wrap-around.

### parse_label Routine
The `parse_label` routine needs to do a few things. The first of
which, it needs to scan the text after the `#`, find the end of
the identifier and verify that the identifier is correct. I
decided that the identifier is simply any of `_`, `a-z`, `A-Z` or
`0-9`--no other special characters allowed. I'm also allowing them
to begin with digits which I think a lot of languages avoid. I can
change it if needed. So this `parse_label` code dispatches the
identifier handling to another routine that I can reuse for other
directive syntax that references identifiers. Here it is:
```machinecode
; +700, 1500 
; #parse_label
; [48 83 EC 08]                     ; sub rsp, 08h
; [E8 ->> parse_ident]              ; call parse_ident
;				disp: 15A0 - 1509 = 97
; [73 -> pl_valid_ident]            ; jnc pl_valid_ident
;				disp: 1521 - 150B = 16
; [48 8D 05 ->> s_invalid_ident]    ; lea rax, s_invalid_ident
;				disp: 3104 - 1512 = 1BF2 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 08 E8 97 00 00 00 73 16 48 8D 05 F2 1B
```
A little stack alignment was necessary for the error handling code
that calls out to `KERNEL32`. The same error handling pattern is
repeating here where I `jnc` otherwise fall through to the code to
report the syntax error with the `s_invalid_ident` string.

```machinecode
; +712, 1512
; [48 89 05 ->> syntax_err_str]     ; mov [syntax_err_str], rax
;               disp: 01930240 - 1519 = 0192ED27
; [48 8B F2]                        ; mov rsi, rdx
; [E9 ->> syntax_err]               ; jmp syntax_err
;               disp: 1340 - 1521 = FFFFFE1F
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 48 89 05 27 ED 92 01 48 8B F2 E9 1F FE FF
```
Here I reset `rsi` to `rdx` so that it'll point to the beginning
of the label. There's a lot of stuff one could do for error
handling, as a language becomes more sophisticated and shared with
others, having robust error handling is really necessary.

### Simple Identifier Parsing
So there's a fork in the road here. Instead of showing the rest of
`parse_label`, I'll step into the `parse_ident` routine:
```machinecode
; +7A0, 15A0
; #parse_ident
; [48 8B D6]            ; mov rdx, rsi
; [4D 33 C0]            ; xor r8, r8
; [33 C0]               ; xor eax, eax
;
; +,15A8
; #id_next_char
; [49 80 F8 20]         ; cmp r8b, 20h
; [77 -> id_invalid]    ; ja ?? 
;               disp: 15DA - 15AE = 2C
; [49 FF C0]            ; inc r8
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8B D6 4D 33 C0 33 C0 49 80 F8 20 77 2C 49 FF
```
I started by storing the current `rsi` in `rdx` so that `rdx` can
be used as the pointer to the beginning of the identifier. Then
I'm clearing `r8` and `eax`. Then the main loop begins. I'm
limiting identifiers to 32 characters `20h` and that's what I'm
checking here. `r8` counts the number of chars. In hindsight the
`REX` prefix could have maybe been `41` for `r8d` instead. The
next section of code scans the identifier:
```machinecode
; +7B1, 15B1
; [AC]                  ; lodsb
; [8A C8]               ; mov cl, al
; [3C 5F]               ; cmp al, 5Fh
; [74 -> id_next_char]  ; je ?? 
;               disp: 15A8 - 15B8 = F0
; [2C 30]               ; sub al, 30h
; [3C 0A]               ; cmp al, 0Ah
; [72 -> id_next_char]  ; jb ?? 
;               disp: 15A8 - 15BE = EA
; [8A C1]               ; mov al, cl
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C0 AC 8A C8 3C 5F 74 F0 2C 30 3C 0A 72 EA 8A C1
```
I'm using `cl` to store a copy of `al` so I can restore it after.
The first character I check for is `5Fh` which is `_`. This one is
by itself outside of any range. If that doesn't match, I try
digits. I subtract `30h` and compare with `0Ah`, if below, its a
digit 0-9, otherwise I reset `al` and keep checking below:
```machinecode
; +7C0, 15C0
; [0C 20]               ; or al, 20h
; [2C 61]               ; sub al, 61h
; [3C 19]               ; cmp al, 1Ah
; [72 -> id_next_char]  ; jb ?? 
;               disp: 15A8 - 15C8 = E0
; [8A C1]               ; mov al, cl
; [3C 3B]               ; cmp al, 3Bh
; [74 -> id_done]       ; je id_done
;               disp: 15DF - 15CE = 11
; [3C 0D]               ; cmp al, 0Dh
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0C 20 2C 61 3C 1A 72 E0 8A C1 3C 3B 74 11 3C 0D 
```
Now since at this point, all I'm interested in is whether the
character is a-z or A-Z, preserving the case isn't a requirement.
I can `or al, 20h` to force on the 6th bit which will turn an
uppercase character into its lowercase counterpart. Then I just
have to subtract `61h` which is `a` and if the char is less than
`1Ah` it's in the range of `a-z`. Also, by the way, I'm just using
the Windows Calculator's Programmer Mode to do the address
arithmetic in hex. After the identifier characters are checked, I
then check for the semicolon char, `3Bh` and then the carriage
return `0Dh`.

```machinecode
; +7D0, 15D0
; [74 -> id_done]       ; je id_done
;               disp: 15DF - 15D2 = 0D
; [3C 20]               ; cmp al, 20h
; [74 -> id_done]       ; je id_done
;               disp: 15DF - 15D6 = 09
; [3C 09]               ; cmp al, 09h
; [74 -> id_done]       ; je id_done
;               disp: 15DF - 15DA = 05
;
; +,15DA
; #id_invalid
; [48 FF CE]            ; dec rsi
; [F9] 	                ; stc
; [C3]	                ; ret
;
; +,15DF
; #id_done
; [49 80 F8 01]         ; cmp r8b, 01h
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 74 0D 3C 20 74 09 3C 09 74 05 48 FF CE F9 C3 49
```
I also checked for a space `20h` and tab `09h`. In the
`id_invalid` case, I'm moving `rsi` back one and setting the carry
flag. The last compare I added after the fact as I realized I had
forgotten to handle the empty case and it was easy to tag this on
to the end instead of having to rework more displacements.
```machinecode
; +7E2, 15E2
; [74 -> id_invalid]    ; je id_invalid
;               disp: 15DA - 15E5 = F5
; [48 FF CE]            ; dec rsi
; [C3]                  ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 80 F8 01 74 F5 48 FF CE C3 00 00 00 00 00 00 00
```

### Checking For Duplicates
Now let me pop back out to the `parse_label` routine. The code to
handle a valid identifier needs to check whether the identifier
already exists:
```machinecode
; +721, 1521
; #pl_valid_ident
; [48 8B CE]                        ; mov rcx, rsi
; [48 2B CA]                        ; sub rcx, rdx
; [E8 ->> lookup_sym]               ; call lookup_sym
;               disp: 15F0 - 152C = C4
; [72 -> pl_valid_sym] 	            ; jc pl_valid_sym
;               disp: 1544 - 152E = 16
; [48 8D 05 ->> s_sym_redef]        ; lea rax, s_sym_redef
;               disp: 3122 - 1535 = 1BED
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF 48 8B CE 48 2B CA E8 C4 00 00 00 72 16 48 8D
```
The `lookup_sym` routine just does a linear scan through the
entire array and if the identifiers match, it'll compare them. If
a match is found, a pointer to the symbol is returned in `rax`,
otherwise the carry flag is set prior to returning.

```machinecode
; #lookup_sym
; [56] 	                        ; push rsi
; [57] 	                        ; push rdi
; [4C 8B C1]                    ; mov r8, rcx
; [48 8D 05 ->> symbols]        ; lea rax, symbols
;               disp: 0180423A - 15FC = 01802C3E
; [4C 8B D8]                    ; mov r11, rax
; [44 0F B7 15 ->> symbols_len] ; movzx r10d, symbols_len
;               disp: 01804238 - 1607 = 01802C31
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 56 57 4C 8B C1 48 8D 05 3E 2C 80 01 4C 8B D8 44
```
I'm saving `rsi` and `rdi` since those are set up for the outer
most parser loop but I needed them in this routine. `rcx` holds
the length of the lookup string. I get the pointer to the symbols
in `rax` and then the length in `r10`. I'm also taking a copy of
the symbols in `r11`.

```machinecode
; + 807, 1607
; #ls_loop_syms
; [49 FF CA]                    ; dec r10
; [78 -> ls_not_found]          ; js ls_not_found
;                   disp: 1632 - 160C = 26
; [49 8B C3]                    ; mov rax, r11
; [41 B9 4B 00 00 00]           ; mov r9d, 4Bh
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0F B7 15 31 2C 80 01 49 FF CA 78 26 49 8B C3 41
```
The loop starts at the end of the symbols array. In hindsight I'm
not sure why I did it this way. I could have just subtracted `4Bh`
from `rax` each iteration, comparing with the symbols addr to end
the loop. Oh well, I'll keep it like this for now. `4Bh` is the
size of a symbol.
```machinecode
; +815, 1615
; [4D 0F AF CA]                 ; imul r9, r10
; [49 03 C1]                    ; add rax, r9
; [0F B6 48 08]                 ; movzx ecx, byte ptr [rax+08h]
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 B9 4B 00 00 00 4D 0F AF CA 49 03 C1 0F B6 48 09

; +820, 1620
; [41 3B C8]                    ; cmp ecx, r8d
; [75 -> ls_loop_syms]          ; jne ls_loop_syms
;                   disp: 1607 - 1625 = E2
; [48 8D 78 0A]	                ; lea rdi, [rax + 0Ah]
; [48 8B F2]                    ; mov rsi, rdx
; [F3 A6]                       ; repe cmpsb
; [74 -> ls_done]               ; jz ls_done
;                   disp: 1633 - 1630 = 03
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 41 3B C8 75 E2 48 8D 78 0A 48 8B F2 F3 A6 74 03 
```
First I compare the length of the lookup with the length of the
symbol's identifier. If they match lengths, I setup and run `rep
cmpsb` to compare the two identifiers. If they match, I jump to
done.
```machinecode
; +830, 1630
; [EB -> ls_loop_syms]          ; jmp ls_loop_syms
;               disp: 1607 - 1632 = D5
; +,1632
; #ls_not_found
; [F9]                          ; stc
;
; +,1633
; #ls_done
; [49 8B C8]                    ; mov rcx, r8
; [5F]                          ; pop rdi
; [5E]	                        ; pop rsi
; [C3]                          ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 EB D5 F9 49 8B C8 5F 5E C3 00 00 00 00 00 00 00
```
If it's not found, I set the carry flag. I restore `rdi` and `rsi`
before returning. I also put the count back in `rcx`.

Back out in the `parse_label` routine I pick up the error handling
code in a similar way to before.
```machinecode
; +735, 1535
; [48 89 05 ->> syntax_err_str]	    ; mov [syntax_err_str], rax
;               disp: 01930240 - 153C = 0192ED04
; [48 8B F2]                        ; mov rsi, rdx
; [E9 ->> syntax_err]               ; jmp syntax_err
;               disp: 1340 - 1544 = FFFFFDFC
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 05 ED 1B 00 00 48 89 05 04 ED 92 01 48 8B F2 E9

; +744, 1544
; #pl_valid_sym
; [45 33 C0]                        ; xor r8d, r8d
; [48 8D 05 ->> symbols_len]        ; lea rax, symbols_len
;               disp: 01804238 - 154E = 01802CEA
; [66 81 38 00 20]                  ; cmp word ptr [rax], 2000h
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FC FD FF FF 45 33 C0 48 8D 05 EA 2C 80 01 66 81
 ```
In the valid case I'm making sure there's space to add a new
symbol. If not I handle the error.
```machinecode
; +753, 1553
; [76 -> pl_sym_in_range]           ; jbe pl_sym_in_range
;               disp: 156B - 1555 = 16
; [48 8D 05 ->> s_sym_ovf]          ; lea rax, s_sym_ovf
;               disp: 3144 - 155C = 1BE8
; [48 89 05 ->> syntax_err_str]	    ; mov [syntax_err_str], rax
;               disp: 01930240 - 1563 = 0192ECDD
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 38 00 20 76 16 48 8D 05 E8 1B 00 00 48 89 05 DD
```
And then I add the symbol to the list.
```machinecode
; +763, 1563
; [48 8B F2]                        ; mov rsi, rdx
; [E9 ->> syntax_err]               ; jmp syntax_err
;               disp: 1340 - 156B = FFFFFDD5
; +,156B
; #pl_sym_in_range
; [4C 8D 0D ->> symbols]            ; lea r9, symbols
;		        disp: 0180423A - 1572 = 01802CC8
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 EC 92 01 48 8B F2 E9 D5 FD FF FF 4C 8D 0D C8 2C

; +773, 1573
; [E8 ->> add_sym]                  ; call add_sym
;               disp: 1640 - 1577 = C9
; [48 83 C4 08]                     ; add rsp, 08h
; [C3]                              ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 80 01 E8 C9 00 00 00 48 83 C4 08 C3 00 00 00 00
```
This calls the `add_sym` procedure that will track the label
symbol. At this point, `rax` still has the pointer to the
`symbols_len`, `rcx` has the length of the new identifier, `r8` is
zeroed and right before calling, I'm loading the address of
`symbols` into `r9`. And to conclude the `parse_label` routine,
the stack pointer is placed back where it started before
returning. Here's the `add_sym` routine:
```machinecode
; +840, 1640
; #add_sym
; [56]                          ; push rsi
; [57]                          ; push rdi
; [4C 8B D0]                    ; mov r10, rax
; [0F B7 00]                    ; movzx eax, word ptr [rax]
; [6B C0 4B]                    ; imul eax, 4Bh
; [49 03 C1]                    ; add rax, r9
; [44 88 00]                    ; mov byte ptr [rax], r8b
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 56 57 4C 8B D0 0F B7 00 6B C0 4B 49 03 C1 44 88
```
I'm saving `rsi` and `rdi` again here for the same reason. I'm
also squirreling away `symbols_len` pointer into `r10` and then
reading the 16-bit value at the address and zero extending it into
`eax` via `movzx reg32, reg/mem16`. After that I scale it by the
size of a symbol record and add that offset with the base symbols
pointer in `r9` to get the address of the last element. Now that
the pointer to the new symbol is in `rax`, I begin to fill in some
of the memory for the different fields. The first is the very last
instruction above to `mov byte ptr [rax], r8b`. That first byte of
the symbol is the type which is `0` for labels. The next two
fields are the `dword` values for the real and virtual addresses:
```machinecode
; +851, 1651
; [44 8B 05 ->> real_addr]      ; mov r8d, real_addr
;               disp: 01804230 - 1658 = 01802BD8
; [44 89 40 01]                 ; mov dword ptr [rax + 01h], r8d
; [44 8B 05 ->> virt_addr]      ; mov r8d, virt_addr
;               disp: 01804234 - 1663 = 01802BD1
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 44 8B 05 D8 2B 80 01 44 89 40 01 44 8B 05 D1

; +863, 1663
; [44 89 40 05]	                ; mov dword ptr [rax + 05h], r8d
; [88 48 09]                    ; mov byte ptr [rax + 09h], cl
; [48 8D 78 0A]	                ; lea rdi, [rax + 0Ah]
; [48 8B F2]                    ; mov rsi, rdx
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2B 80 01 44 89 40 05 88 48 09 48 8D 78 0A 48 8B
```
I reused `r8d` to load the current `real_addr` and `virt_addr` and
write them into the symbol record. I then write the length of the
identifier and load the address of the location where the
identifier should be copied to in the symbol into `rdi`. I then
put the current identifier into `rsi`--it was still there in `rdx`
from before. The last part was to write the string into the record
and increment the length for which I still had the address in
`r10`. 
```machinecode
; +871, 1671
; [F3 A4]                       ; rep movsb
; [66 41 FF 02]	                ; inc word ptr [r10]
; [5F]                          ; pop rdi
; [5E]                          ; pop rsi
; [C3]                          ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 F2 F3 A4 66 41 FF 02 5F 5E C3 00 00 00 00 00 00
```

### Ending
The last thing to do is handle the tail of the label. Prior to
this, the parser was pretty simple. I had to handle comments and
strings of bytes. If I encountered a comment, I simply scanned to
the newline character `0Ah` and then advanced the line. If I
ended up on a character that wasn't considered whitespace or
newline, I'd assume it was a hex byte and try to parse it. If
parsing the byte failed, it had to be a syntax error. So naturally
out of that, trailing comments worked just fine. I could have a
string of bytes and each one would get parsed one at a time but
then if I detected a `; (3Bh)`, I'd just eat the rest of the line.

Now the parser needs to be a little bit more specific. If a line
contains a label, it must only contain a label. So after I've
parsed a valid label, I need to enforce that what comes after is
only whitespace or a comment which is ended with a newline. On a
side note there's a hole in the logic at the start of the label.
I don't think there's anything stopping this from parsing:
`F0 00 #haha` since the hex byte parsing hasn't been touched yet.
I'm opting to leave it like that for now since I'm going to
revisit the byte parsing anyways. She code for handling the ending
is pretty simple:
```machinecode
; +780, 1580
; #parse_ending
; 
; #pe_next_char
; [AC]                      ; lodsb
; [3C 20]                   ; cmp al, 20h
; [74 -> pe_next_char]      ; je pe_next_char
;                   disp: 1580 - 1585 = FB 
; [3C 09]                   ; cmp al, 09h
; [74 -> pe_next_char]      ; je pe_next_char
;                   disp: 1580 - 1589 = F7
; [3C 0D]                   ; cmp al, 0Dh
; [74 -> pe_next_char]      ; je pe_next_char
;                   disp: 1580 - 158D = F3
; [3C 0A]                   ; cmp al, 0Ah
; [74 -> pe_done]           ; je pe_done
;                   disp: 159C - 1591 = 0B
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 AC 3C 20 74 FB 3C 09 74 F7 3C 0D 74 F3 3C 0A 74

; +791, 1591
; [3C 3B]                   ; cmp al, 3Bh
; [75 -> pe_invalid_ending] ; jne pe_invalid_ending
;	                disp: 159B - 1595 = 06
;
; #pe_skip_comment
; [AC]                      ; lodsb
; [3C 0A]                   ; cmp al, 0Ah
; [75 -> pe_skip_comment]   ; jne pe_skip_comment
;                   disp: 1595 - 159A = FB
; [C3]	                    ; ret
;
; #pe_invalid_ending
; [F9]                      ; stc
;
; #pe_done
; [C3]                      ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0B 3C 3B 75 06 AC 3C 0A 75 FB C3 F9 C3 00 00 00
```
It's just going to load each byte and validate it's an allowed
line ending byte. If it encounters a comment it'll loop and ignore
all characters until finding the `0Ah` newline char. Again, this
routine sets the carry flag to indicate failure. So if the carry
flag gets set, it means it's a syntax error. And recall from
before:
```machinecode
; #parser_patch1_out
; +670, 1470
; [3C 23]                       ; cmp al, 23h
; [75 -> pp1_not_label]         ; jne pp1_not_label
;           disp: 1497 - 1474 = 23
; [E8 ->> parse_label]          ; call parse_label
;           disp: 1500 - 1479 = 87
; [E8 ->> parse_ending]         ; call parse_ending
;           disp: 1580 - 147E = 102
; [0F 83 ->> pi_next_line]      ; jnc next_line
;           disp: 12AF - 1484 = FFFFFE2B
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3C 23 75 23 E8 87 00 00 00 E8 02 01 00 00 0F 83
```
If carry is not set, the code jumps all the way back up to the
original `parse_input` loop to handle the next line in the source
file.

### Reflection Time
The first thing I want to mention is that I'm aware that there are
quite a few performance sins being committed here. That is partly
intentional. I'm trying to balance minimal code with the most
straightforward implementation. Throughout the series I caught
myself writing explanations or justifications for certain bits of
code that were sub-optimal and had to pull myself out of it.
There's enough to chew on here already so-to-speak. And I had to
make a decision on whether to focus on that or not and decided
that it wouldn't make sense to do so just yet. At some point I
will explore using `rdtsc` probes to measure performance. I'll
most likely write some small experiment programs to demonstrate
some A/B comparisons to measure the effects of things like bad
instruction alignment and poor cache utilization. There's a lot
more I could call out and mention but I just wanted to address
that I'm aware of these issues for the most part and have opted to
live with them.

Another thing to call out is that, at this point, these posts are
mainly for posterity. I'm dating each entry on the date that they
should have been done by so they get sorted properly but I was
about a day or two behind until this post which for various
reasons was delayed about 10 days (lol).

My writing is unpolished and may seem half-assed at times. In a
way, that's intentional. Sure it may be lazy too, but I think that
even prior to LLMs, tech focused blogs and content try too hard to
seem professional and polished. There's a natural tendency for us
to try to present some heightened version of ourselves or our
work--we want to impress our peers and would be readers. I'm
deliberately trying to avoid that. The thing is, even if you try
your hardest to sound authoritative and present your work with the
veneer of peak professionalism, the work is the work and it speaks
for itself.  You can write a fancy markdown with mermaid charts
and UML diagrams and all of that, but is the code good? People are
allured by the professional seeming document--it seems official
and legitimate. We all fall into the trap, sometimes it's innocent
and unintentional, other times (often?) it's a con, a marketing
scam, a misdirection.

One last thing I was reminded of while writing this specific post
was that register usage is tricky! The trap I often fall into is
that at the beginning of some routine, I choose registers somewhat
haphazardly, and then when I get further along I end up realizing
I need this data here in this register and that data there in that
one and now I've painted myself into a corner. In this particular
program I'm treating `rdi` and `rsi` carefully as they get used
by the string instructions. But I think a general rule I should
have been following was to store long-lived but infrequently
accessed data in the extended general purpose registers
(`r8-r15`). It's unfortunate to have to add a `REX` prefix to
instructions that otherwise wouldn't need it just to access one of
those extended registers.

Here's the listing for [Day
17](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day17.hex)
