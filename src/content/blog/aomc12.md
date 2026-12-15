---
title: 'AoMC x64 Day 12'
description: 'day12'
pubDate: 2026-12-12
tags: ['AoMC', 'coding']
---

### Parsing Comments
So last time I was able to get the file opening working and at
this point I was ready to start parsing comments. Before getting
to the fun stuff, I had to clear the way:
```machinecode
; size_error:
; 460: 48 8D 0D ?? ?? ?? ?? (lea rcx, s_size_err) (30A2)
; disp: 30A2 - 1267 = 1E3B 
; :E8 ?? ?? ?? ?? (call print) (1070)
; disp: 1070 - 126C = FFFFFE04 
; :48 8D 0D ?? ?? ?? ?? (lea rcx, inpath) (4008)
; disp: 4008 - 1273 = 2D95
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 0D 3B 1E 00 00 E8 04 FE FF FF 48 8D 0D 95

; 473:41 FF C7 (inc r15d)
; :E8 ?? ?? ?? ?? (call print) (1070)
; disp: 1070 - 127B = FFFFFDF5
; :B9 02 00 00 00 (mov ecx, 3)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2D 00 00 41 FF C7 E8 F5 FD FF FF B9 03 00 00 00

; 480:FF 15 ?? ?? ?? ?? (call ExitProcess) (2108)
; disp: 2108 - 1286 = E82
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF 15 82 0E 00 00 00 00 00 00 00 00 00 00 00 00

; parse_input2:
; 490:81 F9 FF FF FF 00 (cmp ecx, 00FFFFFFh)
; :73 C8 (jae size_error)
; :48 8D 35 ?? ?? ?? ?? (lea rsi, [read_buf]) 4222
; 			disp: 4222 - 129F = 2F83
; :C6 04 0E 0A (mov byte ptr [rsi+rcx], 0Ah)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 81 F9 FF FF FF 00 73 C8 48 8D 35 83 2F 00 00 C6
```

So I moved the `size_error` code above the `parse_input2` code. I
also remembered to tweak the displacements that referenced them.
To simplify parsing later on I'm adding a newline char one past
the last byte. I also updated the check so that the max supported
filesize is 16MB - 1 byte to make room in the edge case. 

```machinecode
; 4A3:4C 8D 6C 0E 01 (lea r13, [rsi+rcx+1])
; :EB 05 (jmp next_line)

; eat_comment: (RVA 0x12AA)
; :AC (lodsb)
; :3C 0A (cmp al, 0Ah)
; :75 FB (jne eat_comment)

; next_line: (RVA 0x12AF)
; :49 3B F5 (cmp rsi, r13)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 04 0E 0A 4C 8D 6C 0E 01 EB 05 AC 3C 0A 75 FB 49
```

So I'm keeping track of the address after the last byte I just
added (`0Ah` is `\n`). Then I'm jumping to the line handling code.
This keeps track of the current line and checks if `rsi` hit `r13`
(the end) yet. But before that, the code to eat the comment is
what allows me to just ignore the rest of the line once I hit a
`;` char. So here I'm just using `lodsb` as a lazy way to read the
next byte and advance `rsi` in a single byte opcode. The byte gets
loaded into `al` so I then compare for the newline char and keep
eating until I reach it. This is why I appended the newline at the
end of the file: to guarantee every line ends in one.

```machinecode
; 4B2: 73 ?? (jae done)
;			disp: 12D1 - 12B4 = 1D
; :48 8B DE (mov rbx, rsi)
; :41 FF C4 (inc r12d)

; next_char: (RVA 0x12BA)
; :AC (lodsb)
; :3C 20 (cmp al, 20h)
; :74 FB (je next_char) 12BA
; :3C 09 (cmp al, 09h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3B F5 73 1D 48 8B DE 41 FF C4 AC 3C 20 74 FB 3C
```

Now the rest of the `next_line` code. It's just checking the end
codition and using `rbx` to store the start of the line. I'm also
using `r12` to track the current line since I'd like to report it
later on in the event of an error. Keeping the start of line
pointer around will also prove useful for that reason--to provide
context for error reporting. The `next_char` code is set up right
now to just eat spaces, tabs and also check for comments and
newlines.

```machinecode
; 4C1: 74 F7 (je next_char)
; :3C 0D (cmp al, 0Dh)
; :74 F3 (je next_char)
; :3C 0A (cmp al, 0Ah)
; :74 E4 (je next_line)
; :3C 3B (cmp al, 3Bh)
; :74 DB (je eat_comment)
; :EB ?? (jmp invalid_char_err) 12E0
; 			disp: 12E0 - 12D1 = 0F
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 09 74 F7 3C 0D 74 F3 3C 0A 74 E4 3C 3B 74 DB EB
```

If it's none of the above, it's an error for now. So the only
supported valid data are spaces (`09h`,`20h`, `0Dh`), comments and
newlines. For this post, I'm keeping the error reporting out. I
simply exit with code 5:
```machinecode
; done: (RVA 0x12D1)
; 4D4: 48 83 C4 38 (add rsp, 38h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0F 48 83 C4 38 C3 00 00 00 00 00 00 00 00 00 00

; invalid_char_err: (RVA 0x12E0)
; 4E0: B9 05 00 00 00 (mov ecx, 5)
; :FF 15 1D 0E 00 00 (call ExitProcess)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 B9 05 00 00 00 FF 15 1D 0E 00 00 00 00 00 00 00
```

To test it out I made a few test files for positive and negative
tests. Things seem to work nominally so far!

### What's Next?
Next I'll add error reporting that gives the file/line/col of the
failure and then prints the failing line with a little `^`
pointing to the offset where the error was encountered. Once
that's done, I can start to set up the byte conversion code.
Here's [the
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day12.hex).
