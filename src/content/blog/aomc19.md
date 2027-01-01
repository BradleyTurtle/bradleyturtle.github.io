---
title: 'AoMC x64 Day 19'
description: 'day19'
pubDate: 2026-12-19
tags: ['AoMC', 'coding']
---

### Byte Spans
Today I'm going to implement byte spans. The more I work on this
program, the more the need for it is felt. I've gotten pretty good
at dealing with the tedium, but it'll be nice to be able to use
this syntax. So here's the syntax I'm implementing today:
```machinecode
; This is a byte span
[11 22 33 44]
```
Raw bytes have to be specified within square brackets. Spans
cannot span multiple lines. The reasoning I had behind this syntax
was to allow bytes to be grouped for easier symbolication later
on. The rest of the syntax I need to implement will be implemented
within byte spans. The implementation began at the top of the
`pp1_not_directive` label:
```machinecode
; #pp1_not_directive            ; RVA 14BE
; [3C 5B]                       ; cmp al, 5Bh
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 48 89 05 87 ED 92 01 E9 82 FE FF FF 3C 5B 
```
Just the last two bytes of this row for the `cmp` that checks for
the `[`. Note that I'm overwriting all of the code that finished
up this patch and jumped back up to the bottom of the loop in
parse input. 

```machinecode
; +6C0, 14C0
; [75 -> pp1_unexpected_char]   ; jne pp1_unexpected_char
;           disp: 14D3 - 14C2 = 11
; [E8 ->> parse_byte_span]      ; call parse_byte_span
;           disp: 1770 - 14C7 = 02A9
; [E8 ->> parse_ending]         ; call parse_ending
;			disp: 1580 - 14CC = B4
; [72 -> pp1_invalid_ending]	; jc pp1_invalid_ending
; 			disp: 14AB - 14CE = DD
; [E9 ->> pi_next_line]	        ; jmp pi_next_line
;           disp: 12AF - 14D3 = FFFFFDDC
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 75 11 E8 A9 02 00 00 E8 B4 00 00 00 72 DD E9 DC 
```
If it's not a `[` at this point, it's an invalid char. Then I'm
calling the new routine `parse_byte_span` followed by checking the
line ending as usual. I am jumping up to the same code that
handled the invalid syntax for bad line endings from the directive
parsing code that precedes this code to avoid duplication. Then
I'm jumping up to the next line handling code at the top of
`parse_input`.

```machinecode
; +6D3, 14D3
; #pp1_unexpected_char
; [48 8D 05 ->> s_unexpected_err]   ; lea rax, s_unexpected_err
;           disp: 30B7 - 14DA = 1BDD
; [48 89 05 ->> syntax_err_str]     ; mov [syntax_err_str], rax
;           disp: 01930240 - 14E1 = 0192ED5F
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FD FF FF 48 8D 05 DD 1B 00 00 48 89 05 5F ED 92

; +6E1, 14E1
; [E9 ->> syntax_err]               ; jmp syntax_err
;           disp: 1340 - 14E6 = FFFFFE5A
; #pp1_done
; [48 83 C4 38]                     ; add rsp, 38h
; [C3]                              ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 01 E9 5A FE FF FF 48 83 C4 38 C3 00 00 00 00 00
```
The error handling as well as the final cleanup code for parse
input lives here now.

Now for the parse byte span code:
```machinecode
;;;;;;;;;;;;;;;;;;;
;;; PARSE BYTE SPAN
; +970, 1770
; #parse_byte_span 	; RVA 1770
; [48 83 EC 08]                 ; sub rsp, 08h

; #pb_loop_span                 ; RVA 1774
; [AC]                          ; lodsb
; [3C 5D]                       ; cmp al, 5Dh
; [74 -> pb_done]               ; je pb_done
;           disp: 17AA - 1779 = 31
; [3C 20]                       ; cmp al, 20h
; [74 -> pb_loop_span]          ; je pb_loop_span
;           disp: 1774 - 177D = F7
; [3C 09]                       ; cmp al, 09h
; [74 -> pb_loop_span]          ; je pb_loop_span
;           disp: 1774 - 1781 = F3
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 08 AC 3C 5D 74 31 3C 20 74 F7 3C 09 74
```
The routine starts by looping, loading a byte and checking for the
closing `]` (`5Dh`) and then space and tab. The closing bracket
obviously ends the loop and space and tab gets ignored. If it's
none of the above, it's assumed to be a hex byte:
```machinecode
; +981, 1781
; [E8 ->> parse_hex]            ; call parse_hex
;           disp: 12E0 - 1786 = FFFFFB5A
; [72 -> pb_invalid]            ; jc pb_invalid
;           disp: 1797 - 1788 = 0F
; [AA]                          ; stosb
; [FF 05 ->> real_addr]         ; inc [real_addr]
;           disp: 01804230 - 178F = 01802AA1
; [FF 05 ->> virt_addr]         ; inc [virt_addr]
;           disp: 01804234 - 1795 = 01802A9F
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 F3 E8 5A FB FF FF 72 0F AA FF 05 A1 2A 80 01 FF
```
If `parse_hex` flips the carry flag, it's an invalid byte span. If
the hex byte got parsed, I'm storing it in the destination file
with `stosb` and then incrementing the real and virt addresses.

```machinecode
; +995, 1795
; [EB -> pb_loop_span]          ; jmp pb_loop_span
;               disp: 1774 - 1797 = DD

; #pb_invalid                   ; RVA 1797
; [48 8D 05 ->> s_unexpected_err] ; lea rax, s_unexpected_err
;           disp: 30B7 - 179E = 1919
; [48 89 05 ->> syntax_err_str] ; mov [syntax_err_str], rax
;           disp: 01930240 - 17A5 = 0192EA9B
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 05 9F 2A 80 01 EB DD 48 8D 05 19 19 00 00 48 89
```
After that byte got parsed, I'm unconditionally jumping back to
the top of the loop. Then the error handling and cleanup:
```machinecode
; +9A5, 17A5
; [E9 ->> syntax_err]           ; jmp syntax_err
;           disp: 1340 - 17AA = FFFFFB96

; #pb_done                      ; RVA 17AA
; [48 83 C4 08]                 ; add rsp, 08h
; [C3]                          ; ret
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 05 9B EA 92 01 E9 96 FB FF FF 48 83 C4 08 C3 00
```

And that's it for byte spans for now. Here's the [full day 19
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day19.hex)

### Up Next
In the next post, I'll be tackling the displacement operators
`->>` and `->` for `disp32` and `disp8` respectively. This will
require some more bookkeeping to resolve forward references and a
fixup pass that happens once the entire file is parsed.
