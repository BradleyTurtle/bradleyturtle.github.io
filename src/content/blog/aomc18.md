---
title: 'AoMC x64 Day 18'
description: 'day18'
pubDate: 2026-12-18
tags: ['AoMC', 'coding']
---

### Address Directives
In this post I'll be adding "address directives" to my little
machine language parser, `tml`. To be specific, these directives
look like this:
```machinecode
@virt 1000
@real 04
```
Both the 32-bit `real_addr` and `virt_addr` variables start at 0
and advance for each byte inserted into the destination file.
These directives manually advance them. The practical purpose for
this is to control the mapping of file offsets to virtual address
ranges. These two variables form the basis for the reset of the
features for `tml` as it stands. Recall that the program I've been
writing has a `.text` section that starts at file address `0x200`
and the RVA begins at `0x1000`. So in the manual layout, raw
machine code style I'm currently using, there's a mapping. The
mapping is controlled by the PE format headers. This is why I've
been meticulously keeping comments for each row of bytes and
keeping rows in columns of 16 bytes. As I add a byte to the
`.text` section, the file (or raw in PE terminology) address
advances along with the virtual address. So a byte at 0x0201 will
be at RVA 0x1001 and so on. With that, let me show the example
again with some inline comments:
```machinecode
; real, virt
; <- 0, 0
@virt 1000  ; <- 0, 1000
@real 04    ; <- 04, 1004
```
Using the `@virt` will advance just the `virt_addr` independently.
It's also important to note that the addresses can only be
advanced forward. The next odd seeming thing is that when I use 
the `@real 04` it also advances the `virt_addr` by 4. It actually
only advances it by the difference between the new and old
`real_addr`. This is because moving the `real_addr` also inserts
zero bytes into the file to cover the difference since the
`real_addr` is tied to the raw file bytes. Here's another example:
```machinecode
; real, virt
; <- 0, 0
@real 200   ; <- 200, 200
@virt 1000  ; <- 200, 1000
```
This is more akin to the case I have for the `.text` section.
Setting `real` before `virt` is, I anticipate, a common case. But
then here's another example:

```machinecode
; real, virt
; <- 0, 0
@real 200   ; <- 200, 200
@virt 1000  ; <- 200, 1000
@real 400   ; <- 400, 1400
@virt 2000  ; <- 400, 2000
```
This can represent two sections with their raw to virtual
mappings. So far I've just manually been advancing the addresses,
but this should also illustrate the behavior: 
```machinecode
; real, virt
; <- 0, 0
@real 200   ; <- 200, 200
@virt 1000  ; <- 200, 1000
11 22 33 44 ; <- 204, 1004
@real 400   ; <- 400, 1400
@virt 2000  ; <- 400, 2000
```
Notice the bytes are inserted and both addresses advance by that
number of bytes but when I use `@real 400` after, the `virt_addr`
gets advanced by `new real - old real`. So the intention is for
these directives to allow me to specify the mapping and then
labels will carry with them whatever offset they are at based on
that mapping. This is what will allow me to calculate the
inter and intra-section displacements and also tag sections and
even reference labels when defining the PE headers and things like
the import table.

Now the next thing I decided to allow for was defining pure
virtual sections for uninitialized data, i.e. `.bss`:
```machinecode
; real, virt
; <- 3FF, 13FF
@virt 4000      ; <- 3FF, 4000
#bss            ; this label has 3FF, 4000 now.
#var1           ; This variable begins at RVA 4000
@virt +04       ; <- 3FF, 4004
#var2           ; This one now begins at 4004
```
So I can add the `+` prefix can be added before the value and it
will add the value to the given address instead of setting the
address explicitly. This works for `real` and `virt`. It may come
in handy for `real` for adding a specific amount of padding
without having to worry about tracking the exact offset for
instance--it makes that code relocatable in a sense. For example:

```machinecode
; real, virt
; <- 0, 0
@real 200   ; <- 200, 200
@virt 1000  ; <- 200, 1000
11 22 33 44 ; <- 204, 1004
@real +04    ; <- 208, 1008
; now I can move the bytes along with the padding without
; changing anything.
```
Of course I could also just add the padding bytes manually or
whatever. The more useful bit is using this with `@virt` for
setting up `.bss`. The size for both the explicit and offset form
of the directive is 4 bytes.

### The Implementation
So to implement this I started by setting up the top level code
at the top of the `#pp1_not_label` block of code:
```machinecode
; +692, 1492
; [E9 ->> syntax_err] 			; jmp syntax_err
;			disp: 1340 - 1497 = FFFFFEA9
;
; #pp1_not_label 				; RVA 1497
; [3C 40] 						; cmp al, 40h
; [75 ??]						; jne pp1_not_directive
;			disp: 14BE - 149B = 23
; [E8 ->> parse_directive]		; call parse_directive
;			disp: 1680 - 14A0 = 01E0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 92 01 E9 A9 FE FF FF 3C 40 75 23 E8 E0 01 00 00
```
Initially I stubbed out the displacements for all of the control
flow or memory loads with `??` like before. The syntax in the
comments is still a hodgepodge of old and new but I'm trying to
keep the new code comments mostly in the new syntax that will
ultimately replace the basic syntax the current `trtl` program
supports.
```machinecode
; +6A0, 14A0
; [E8 ->> parse_ending] 		; call parse_ending
;			disp: 1580 - 14A5 = DB
; [0F 83 ->> pi_next_line]		; jnc pi_next_line
;			disp: 12AF - 14AB = FFFFFE04
; [48 8D 05 ->> s_invalid_end] 	; lea rax, s_invalid_end
;			disp: 3160 - 14B2 = 1CAE
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 E8 DB 00 00 00 0F 83 04 FE FF FF 48 8D 05 AE 1C
```
The same ending parse rule is enforced here--a directive may only
be followed by white-space or comment and end with a new line.
This next bit of code concludes the new code and still calls the
`parse_hex` like before.
```machinecode
; +6B2, 14B2
; [48 89 05 ->> syntax_err_str] ; mov [syntax_err_str], rax
;			disp: 01930240 - 14B9 = 0192ED87
; [E9 ->> syntax_err]			; jmp syntax_err
;			disp: 1340 - 14BE = FFFFFE82
; #pp1_not_directive 			; RVA 14BE
; [E8 ->> parse_hex] 			; call parse_hex
;			disp: 12E0 - 14C3 = FFFFFE1D
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 48 89 05 87 ED 92 01 E9 82 FE FF FF E8 1D 
```

One realization I made is that I haven't been commenting my code
aside from the instructions and their encodings. These posts are
more or less serving as my comments for now. Once I've implemented
my features, as part of the rewriting process, I'll add prose to
the code comments as well. Here's the first 16 bytes of the
`parse_directive` routine:
```machinecode
;;;;;;;;;;;;;;;;;;;
;;; PARSE_DIRECTIVE
; +880, 1680
; #parse_directive              ; RVA 1680
; [48 83 EC 08]                 ; sub rsp, 08h
; [8B 06]                       ; mov eax, dword ptr [rsi]
; [45 33 C9]                    ; xor r9d, r9d
; [45 33 DB]                    ; xor r11d, r11d
; [3D 72 65 61 6C]              ; cmp eax, 06C616572h
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 08 8B 06 45 33 C9 45 33 DB 3D 72 65 61
```
Similar to before, I'm nudging the stack pointer for the calling
convention's required 16 byte alignment when jumping to
`syntax_err` specifically. And then some zeroing of registers and
worth mentioning is that I'm just doing a `mov eax, dword ptr
[rsi]` here to read in the four bytes after the detected `@` from
earlier. There's also `lodsd` which does exactly this but that'll
advance `rsi` and I want to also check for `virt` so I figured
I'd just do it this way and move on. But yeah, that last `cmp`
instruction's immediate is just the string `real` in reverse due
to endianness. If that doesn't match, I try `virt`:
```machinecode
; +891, 1691
; [75 -> pd_not_real]           ; jne pd_not_real
;               disp: 1698 - 1693 = 05 
; [41 FF C1]                    ; inc r9d
; [EB -> pd_handle_arg]         ; jmp pd_handle_arg
;               disp: 619F - 6198 = 07

; #pd_not_real (1698)
; [3D 76 69 72 74]              ; cmp eax, 074726976h
; [75 -> pd_not_valid]          ; jne pd_not_valid
;               disp: 16DE - 169F = 3F

; #pd_handle_arg (169F)
; [48 83 C6 04]                 ; add rsi, 04h
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 6C 75 05 41 FF C1 EB 07 3D 76 69 72 74 75 3F 48
```
If it is `real` though, instead of jumping I flip bit zero of
`r9d` with an `inc`. Technically I only need `r9b` here but it's
the same size opcode and is most likely the same cycle count but
mentioning this is more or less to show that I'm thinking these
thoughts here. Anyways, the reason for flagging this is so that
later I can test and handle the case since I still need to
determine if it's an explicit addr or a `+` offset. The `virt`
case leaves that bit clear. If it doesn't match either I'm jumping
to the error handling that'll be forthcoming. The last instruction
moves `rsi` along manually by 4 bytes.

```machinecode
; +8A2, 16A2
; [AC]                          ; lodsb
; [3C 20]                       ; cmp al, 20h
; [75 -> pd_not_valid]          ; jne pd_not_valid
;               disp: 16DE - 16A8 = 36 
; [41 BA 04 00 00 00]           ; mov r10d, 04h
; [AC]                          ; lodsb
; [3C 2B]                       ; cmp al, 2Bh
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 83 C6 04 AC 3C 20 75 36 41 BA 04 00 00 00 AC 3C 
```
At this point I check that the next character is a space--anything
else is a syntax error. Assuming that check passes, I then set a
counter that's used to limit the value to 4 bytes and then I load
what should be the first character of that the value. But this
value can also be a `+` or `2Bh` and that's what this last `cmp`
does.

```machinecode
; +8B1, 16B1
; [75 -> pd_loop_addr]          ; jne pd_loop_addr
;               disp: 16B8 - 16B3 = 05
; [41 83 C9 02]                 ; or r9d, 02h
; [AC]                          ; lodsb

; #pd_loop_addr	    ; RVA 16B8
; [41 FF CA]                    ; dec r10d
; [78 -> pd_addr_parsed]        ; js pd_addr_parsed
;               disp: 16F1 - 16BD = 34
; [E8 ->> parse_hex]            ; call parse_hex
;               disp: 12E0 - 16C2 = FFFFFC1E
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2B 75 05 41 83 C9 02 AC 41 FF CA 78 34 E8 1E FC
```
Now if the `+` character is detected, I set the second bit with
`or r9d, 02h` and load the next character. Then I begin the main
loop for parsing the value, decrementing the counter each time. If
the sign flag flips, the loop is exited. I call the same
`parse_hex` routine as before and will need to check a few things
after it returns:
```machinecode
; +8C2, 16C2
; [73 -> pd_keep_parsing]       ; jnc pd_keep_parsing
;               disp: 16E7 - 16C4 = 23
; [48 8D 05 ->> s_invalid_addr] ; lea rax, s_invalid_addr
;               disp: 31A5 - 16CB = 1ADA
; [41 83 F8 01]	                ; cmp r8d, 01h
; [74 -> pd_syntax_err]         ; je pd_syntax_err
;               disp: 1717 - 16D1 = 46
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF FF 73 23 48 8D 05 DA 1A 00 00 41 83 F8 01 74
```
If the carry flag isn't set, I jump down to a bit of code that
integrates the byte value into the result and continues back up to
the top of the loop (see below). Otherwise I pre-load `rax` with
the error string to mark an invalid address and check if
`parse_hex` left `r8d` at `01h`. If so, it means only one nibble
of a byte was successfully parsed, so it's a syntax error.

```machinecode
; +8D1, 16D1
; [45 84 C0]                    ; test r8b, r8b
; [74 -> pd_addr_parsed]        ; jz pd_addr_parsed
;               disp: 16F1 - 16D6 = 1B
; [41 80 FA 03]                 ; cmp r10b, 03h
; [74 -> pd_syntax_err]	        ; je pd_syntax_err
;               disp: 1717 - 16DC = 3B
; [EB -> pd_addr_parsed]        ; jmp pd_addr_parsed
;               disp: 16F1 - 16DE = 13

; #pd_not_valid         ; RVA 16DE
; [48 8D 05 ->> s_invalid_dir]  ; lea rax, s_invalid_dir
;               disp: 31C0 - 16E5 = 1ADB
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 46 45 84 C0 74 1B 41 80 FA 03 74 3B EB 13 48 8D
```
If `r8b` is zero I'm assuming the value is done and will let the
line ending handling code detect any errors. The last case is that
if this is the first value and the carry flag got set and `r8b` is
non-zero, then I'm flagging it as a syntax error. This covers the
missing first byte case. There's probably a more straightforward
way to handle this but that's what I came up with. Then I put the
error case here since I was worried it was too far away when it
was at the bottom. By that I mean it might have been out of the
128 byte range for a convenient short jump.
```machinecode
; +8E5, 16E5
; [EB -> pd_syntax_err]         ; jmp pd_syntax_err
;               disp: 1717 - 16E7 = 30

; #pd_keep_parsing              ; RVA 16E7
; [41 C1 E3 08]                 ; shl r11d, 8
; [44 0B D8]                    ; or r11d, eax
; [AC]                          ; lodsb
; [EB -> pd_loop_addr]          ; jmp pd_loop_addr
;               disp: 16B8 - 16F1 = C7
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 05 DB 1A 00 00 EB 30 41 C1 E3 08 44 0B D8 AC EB 
```
So this shifts `r11d` to the left by 8 bits and then `or`s
in the new value so the higher order bytes get moved back for each
new byte I parse. And it loads the next byte and jumps back up to
the top.

```machinecode
; +8F1, 16F1
; #pd_addr_parsed       ; RVA 16F1
; [48 8D 05 ->> s_low_addr]     ; lea rax, s_low_addr
;               disp: 3180 - 16F8 = 1A88
; [41 F6 C1 01]	                ; test r9b, 01h
; [74 -> pd_handle_virt]        ; jz pd_handle_virt
;				disp: 1747 - 16FE = 49
; [41 F6 C1 02]	                ; test r9b, 02h
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C7 48 8D 05 88 1A 00 00 41 F6 C1 01 74 49 41 F6
```
This is the code that I jump to after the value is parsed. I
pre-load the message that indicates the specified address is < the
existing one which is an invalid case. Remember that addresses can
only advance through the file, never going back. Then I'm checking
the flag that, if flipped, indicates it's a `real` directive. So I
`jz` to the `virt` handling code if not. The very next thing I'm
doing for the `real` case is checking the next bit to decide how
to handle the value `+` versus no `+`.
```machinecode
; +902, 1702
; [74 -> pd_real_explicit]      ; jz pd_real_explicit
;               disp: 1723 - 1704 = 1F
; [44 01 1D ->> real_addr]      ; add [real_addr], r11d
;               disp: 01804230 - 170B = 01802B25
; [44 01 1D ->> virt_addr]      ; add [virt_addr], r11d
;               disp: 01804234 - 1712 = 01802B22
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C1 02 74 1F 44 01 1D 25 2B 80 01 44 01 1D 22 2B
```
If bit 1 is not set, I jump to the explicit handling, otherwise I
process the value as an offset so I simply add `r11d` to `real`
and `virt_addr`. One other thing I have to do is advance `rdi` by
the number of bytes in the offset. This is what ultimately results
in the file getting padded with zeros:
```machinecode
; +912, 1712
; [49 03 FB]                    ; add rdi, r11
; [EB -> pd_done]               ; jmp pd_done
;                   disp: 1766 - 1717 = 4F
; #pd_syntax_err        ; RVA 1717
; [48 89 05 ->> syntax_err_str] ; mov [syntax_err_str], rax
;                   disp: 01930240 - 171E = 0192EB22
; [E9 ->> syntax_err]           ; jmp syntax_err
;                   disp: 1340 - 1723 = FFFFFC1D
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 80 01 49 03 FB EB 4F 48 89 05 22 EB 92 01 E9 1D
```
So for the real offset case, I just jump down to done which is at
the very bottom of the routine. The syntax error handling just
loads up the error pointer and jumps to the common code for that.

Now to the explicit handling code for the `real` directive:
```machinecode
; +923, 1723
; #pd_real_explicit     ; RVA 1723
; [44 39 1D ->> real_addr]      ; cmp [real_addr], r11d
;               disp: 01804230 - 172A = 01802B06
; [77 -> pd_syntax_err]	        ; ja pd_syntax_err
;               disp: 1717 - 172C = EB
; [41 8B CB]                    ; mov ecx, r11d
; [2B 0D ->> real_addr]         ; sub ecx, dword ptr [real_addr]
;               disp: 01804230 - 1735 = 01802AFB
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FC FF FF 44 39 1D 06 2B 80 01 77 EB 41 8B CB 2B
```
I'm making sure the provided address is above or equal to the
current one After that, I'm calculating the difference between the
old and new address to figure out how many bytes to advance `rdi`
and `virt_addr` by. Then I update them here:
```machinecode
; +935, 1735
; [48 03 F9]                    ; add rdi, rcx
; [01 0D ->> virt_addr]         ; add [virt_addr], ecx
;               disp: 01804234 - 173E = 01802AF6
; [44 89 1D ->> real_addr]      ; mov [real_addr], r11d
;               disp: 01804230 - 1745 = 01802AEB
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0D FB 2A 80 01 48 03 F9 01 0D F6 2A 80 01 44 89 
```
Again, adding this into `rdi` will fill the destination file with
the appropriate amount of padding and similarly will offset the
`virt_addr` by the correct amount. That's the last bit of the
explicit handling for `real` so I jump to done here:
```machinecode
; +945, 1745
; [EB -> pd_done]               ; jmp pd_done
;               disp: 1766 - 1747 = 1F
; #pd_handle_virt       ; RVA 1747
; [41 F6 C1 02]                 ; test r9b, 02h
; [74 -> pd_virt_explicit]      ; jz pd_virt_explicit
;               disp: 1756 - 174D = 09
; [44 01 1D ->> virt_addr]      ; add [virt_addr], r11d
;               disp: 01804234 - 1754 = 01802AE0
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 1D EB 2A 80 01 EB 1F 41 F6 C1 02 74 09 44 01 1D
```
Then the `virt` handling is very similar to start out, checking
bit 1 and all. The offset case is similar but nudging `virt` does
not nudge `real`.

```machinecode
; +954, 1754
; [EB -> pd_done]               ; jmp pd_done
;               disp: 1766 - 1756 = 10
; #pd_virt_explicit     ; RVA 1756
; [44 39 1D ->> virt_addr]      ; cmp [virt_addr], r11d
;               disp: 01804234 - 175D = 01802AD7
; [77 -> pd_syntax_err]         ; ja pd_syntax_err 
;               disp: 1717 - 175F = B8
; #pd_valid_virt        ; RVA 175F
; [44 01 1D ->> virt_addr]      ; add [virt_addr], r11d
;               disp: 01804234 - 1766 = 01802ACE
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 E0 2A 80 01 EB 10 44 39 1D D7 2A 80 01 77 B8 44
```
Then the explicit handling again this is a bit simpler since the
`virt_addr` can move around independently, I don't have to
calculate the difference.

```machinecode
; +966, 1766
; #pd_done              ; RVA 1766
; [48 FF CE]                    ; dec rsi
; [48 83 C4 08]                 ; add rsp, 08h
; [C3]                          ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 01 1D CE 2A 80 01 48 FF CE 48 83 C4 08 C3 00 00
```
Then the last bit of code `dec rsi` re-points `rsi` properly for
the line ending.

The last thing to mention is the new strings, see the listing
linked at the bottom for those if you're interested.

### Testing Things
So far I have just been spot checking the parser by feeding it
various test files. Instead of doing that I wrote a simple batch
script that scans a `tests\` directory and runs the program with
various files. Each file is named like `tst_pos{N}.hex` or
`tst_neg{N}.hex` where `N` is a number and `pos`/`neg` indicates
that the test is a positive or a negative test. Positive tests
should exit with code 0 and negative should exit with 5 for now
since they are just exercising syntax error cases. Here it is:
```bat
@echo off
setlocal enabledelayedexpansion

set passed=0
set failed=0

echo ------------------ 
echo ^| POSITIVE TESTS ^|
echo ------------------ 
for %%f in (tests\tst_pos*.hex) do (
  tml "%%f" NUL >nul 2>nul
  set res=!errorlevel!
  if !res! equ 0 (
    set /a passed+=1
    echo %%f PASSED
  ) else (
    set /a failed+=1
    echo %%f FAILED with code: !res!
  )
)

echo ------------------ 
echo ^| NEGATIVE TESTS ^|
echo ------------------ 
for %%f in (tests\tst_neg*.hex) do (
  tml "%%f" NUL >nul 2>nul
  set res=!errorlevel!
  if !res! equ 5 (
    set /a passed+=1
    echo %%f PASSED
  ) else (
    set /a failed+=1
    echo %%f FAILED with code: !res!
  )
)
echo ~~~~~~~~~~~~~~~~~~~~~~~~~~
echo ^| %passed% PASSED - %failed% FAILED ^|
```

And then I just run `test` from the directory and it'll execute
`tml.exe`. I found a few nasty bugs with this setup too D:
Here's the full [Day 18 listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day18.hex)

### Up Next
Next I'm going to set up the byte span (what I'm calling it I
guess) syntax. The last remaining syntax after that are all things
that belong only in the byte span like `@len` and the syntax for
displacements `->` and `->>` and the syntax for `RVA` and `real`
addresses which I'm not sure about yet. I think something like
using `$blah` for RVA and `%blah` for `real` (file) addresses. I'm
still undecided on that though.
