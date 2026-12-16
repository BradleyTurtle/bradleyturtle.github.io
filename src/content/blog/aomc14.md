---
title: 'AoMC x64 Day 14'
description: 'day14'
pubDate: 2026-12-14
tags: ['AoMC', 'coding']
---

### Buffer Sizing 
At this point the last thing to implement functionality-wise was
the code to parse the ASCII representation of bytes in
hexadecimal into the actual raw bytes. The first thing I had to
think about was the write buffer. By that I mean the buffer that I
plan on using to write out to the file at `outpath` (the 2nd arg
passed to the program). The `read_buf` was given a 16MB cap on its
size. There exists some "minimum" ratio of input to output in
terms of size that represents the most extreme possible case. By
that I mean the case in which the input file is as tightly packed
with data as possible. This case would be no spaces or comments,
just an endless, unbroken string of bytes up to 16MB - 1 byte for
the trailing newline I'm accounting for. So given that, we have a
2:1 ratio because two ascii bytes map to one actual numeric byte.
Since one byte represents each nibble in the input file but once
converted, those two nibbles are packed into a single 8bit number.
So all that's to say, I need my write buffer to be at least half
the size of the read buffer, so I just decided on 8MB. In reality
the ratio is going to be much larger since input files will
contain lots of spaces and comments. 

When I looked at the `.bss` section comments in my working code, I
discovered I had actually not updated it to 16MB! I had it as
`100000h` and even commented it as a `1MB` buffer which is what
what that number represents. It should be `1000000h` instead. That
is just a comment, but the subsequent address was also wrong--the
one I used for the int to string conversion routine. So I started
with correcting the comments before hunting down the other spots
to correct in the source:
```machinecode
; 0x4222
; read_buf db 1000000h dup(?) 16MB buffer
; 0x1004222
; u32tos_buf db 11 dup(?)
; 0x100422D
; write_buf db 800000h dup(?)
```
So I simply added another `0` there. Then I needed to update the
section header to make sure I had enough space for all of this!

```machinecode
; == Section Header 4 ==
; .bss
; 1C0: 2E 62 73 73 00 00 00 00 (Name)
; :00 10 80 01 (VirtualSize) (0x1801000)
; :00 40 00 00 (VirtualAddress)
; Note: A BSS section has no raw data!
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 62 73 73 00 00 00 00 00 10 80 01 00 40 00 00
```
Something else I noticed along the way was that I had given
`.idata` a `VirtualSize` of `0x400` which oddly enough didn't
upset the loader! The reason I thought it should is due to the
`SectionAlignment` field. But given that the loader is fine with
this, perhaps the loader only cares that about the start address
of the section when it does the alignment check. So long as they
are on multiples of `SectionAlignment` and sections don't overlap?
I just rounded it up to the section alignment anyways:
```machinecode
; == Section Header 2 ==
; .idata
; 170:2E 69 64 61 74 61 00 00 (Name)
; 178:00 10 00 00 (VirtualSize)
; 17C:00 20 00 00 (VirtualAddress)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2E 69 64 61 74 61 00 00 00 10 00 00 00 20 00 00
```
And also in the data directory idata entry's size as well:
```machinecode
; .idata
; D0: 00 20 00 00 (RVA)
; :00 10 00 00 (Size)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 20 00 00 00 10 00 00 00 00 00 00 00 00 00 00
```

And then I had to update the `SizeOfImage` to account for the new
section layouts:
```machinecode
; 90:00 50 80 01 (SizeOfImage) (0x01805000)
; :00 02 00 00 (SizeOfHeaders)
; 9C:03 00 (Subsystem: CUI)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 50 80 01 00 02 00 00 00 00 00 00 03 00 00 00
```
Again, rounded up to nearest page size (`0x1000`). This'll be 25MB
when loaded.

Once that was done, and the loader was happy, I went in and fixed
the buffer address calculation for the int to str routine:
```machinecode
; u32tos: (RVA 0x1040)
; 240:8B C1 (mov eax, ecx)
; :4C 8D 0D ?? ?? ?? ?? (lea r9, [itos_buf+11]) (100422D)
; 				disp: 100422D - 1049 = 10031E4
; :4D 8B C1 (mov r8, r9)
; :6A 0A (push 10)
; :41 5A (pop r10)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C1 4C 8D 0D E4 31 00 01 4D 8B C1 6A 0A 41 5A
```

### Hex Parsing
Now that I had the `.bss` section sorted out and I space for what
I'm calling `write_buf`, it was time to make the code changes. The
code for parsing the characters was already set up and I just
needed to add what would effectively amount to the final case. If
no other pattern matched, the code should attempt to parse the
data as hex digits. If it fails to do so, it's an invalid
character. Before that, let me share one thing I ended up doing
that required a bit of rework. For simplicity, I decided to use
`rdi` to hold the `write_buf` pointer. I had to set this up before
the loop since it'll start at the head of the buffer and advance
as parsed bytes get written out. As a result of that, I decided to
move the start of the `parse_input2:` section "up" (lower address)
by seven bytes into the padding that preceded it. Seven bytes
because that's what it takes to encode `lea rdi, [write_buf]`:
```machinecode
; parse_input2: (RVA 0x1289)
; 489:48 8D 3D ?? ?? ?? ?? (lea rdi, [write_buf]) (100422D)
;				disp: 100422D - 1290 = 01002F9D
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF 15 82 0E 00 00 00 00 00 48 8D 3D 9D 2F 00 01 

; 490:81 F9 FF FF FF 00 (cmp ecx, 00FFFFFFh)
; :73 C8 (jae size_error)
; :48 8D 35 ?? ?? ?? ?? (lea rsi, [read_buf]) 4222
; 			disp: 4222 - 129F = 2F83
; :C6 04 0E 0A (mov byte ptr [rsi+rcx], 0Ah)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 81 F9 FF FF FF 00 73 C8 48 8D 35 83 2F 00 00 C6
```
This was the most surgical way to do this--all I had to do was
tweak the `jmp` instruction's displacement to target this new spot
instead of the old one. So now with this setup, I had my input
pointer on `rsi` and my output pointer on `rdi`. The `stosb`
instruction uses `rdi` to write out, advancing `rdi` by each word
written (byte in this case). Similarly with `lodsb`, each byte it
reads into `al` and advances `rsi`. 

The changes to the parsing loop were pretty minimal, I'll explain
below:
```machinecode
; 4C1: 74 F7 (je next_char)
; :3C 0D (cmp al, 0Dh)
; :74 F3 (je next_char)
; :3C 0A (cmp al, 0Ah)
; :74 E4 (je next_line)
; :3C 3B (cmp al, 3Bh)
; :74 DB (je eat_comment)
; :E8 ?? ?? ?? ?? (call parse_hex) (12E0)
; 			disp:12E0 - 12D4 = 0C
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 09 74 F7 3C 0D 74 F3 3C 0A 74 E4 3C 3B 74 DB E8 

; 4D4: 72 ?? (jc invalid_char_err) (1340)
;			disp:1340 - 12D6 = 6A
; :AA (stosb)
; :EB ?? (jmp next_char) (12BA)
;			disp: 12BA - 12D9 = E1
; done: (RVA 0x12D9)
; :48 83 C4 38 (add rsp, 38h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0C 00 00 00 72 6A AA EB E1 48 83 C4 38 C3 00 00
```

So if the comment check fails, I treat whatever is there as a hex
byte. This calls out to a new routine that I'll share below. The
routine reads the character in `al` and will advance `rsi` via
`lodsb` for the next digit. If either is invalid, it'll return
early, setting the carry flag. If it succeeds, `al` will contain
the converted byte. So after I call the routine, the first thing I
do is `jc` to the same invalid char error handling from before.
And then a simple `stosb` is all it takes to write the byte into
the `write_buf`.

Now to parse the hex, I needed to figure out if the character
mapped to a valid hex digit. Valid digits are 0 through 9 and A
through F. I decided letters need to be upper case for now because
that's the style I want to enforce--it just looks cleaner, I don't
know. So the ASCII code for zero is `30h`. If I subtract that from
`al` and then `al` is below or equal to `09h`, the digit must
be in range. If not, it might be `A-F`. Same kind of idea, `A`
maps to `41h` so I subtract it out of `al` and then if it's above
`05h`, it's an invalid digit. At this point I shift the digit left
by 4 bits and or it with the result and loop to the next digit.
Remember, in hex that digits are 4-bits. In this code, I'm hard
coding the loop count to 2 so each invocation of `parse_hex`
handles one byte. So the code converts the byte by subtracting out
the correct offset based on the bottom ASCII of the range, then
writes the nibble into the correct bits of the 8-bit number. At
the end I'm returning the byte in `al` so that the `stosb` will
write that into the `write_buf`.

Here's that code:
```machinecode
; parse_hex:
; 4E0:33 D2 (xor edx, edx)
; :33 C9 (xor ecx, ecx)
; :41 B8 02 00 00 00 (mov r8d, 2)
; next_digit: (RVA 0x12EA)
; :8A C8 (mov cl, al)
; :80 E9 30 (sub cl, 30h)
; :80 F9 09 (cmp cl, 09h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 33 D2 33 C9 41 B8 02 00 00 00 8A C8 80 E9 30 80
```
So I zero out `edx` and `ecx`. Then I'm using `r8d` for counting.
It's worth mentioning that this could definitely be improved a
bit, but I just used the first things that came to mind. I'm using
the `ecx` register as a temp place to copy `al` into. And I'm
using `edx` as the temp place to store the result. The digit loop
does the comparisons for `0-9` here. Then the next bit of code:

```machinecode
; 4F2:76 ?? (jbe accumulate) 1301
; 			disp: 1301 - 12F4 = 0D
; :8A C8 (mov cl, al)
; :80 E9 41 (sub cl, 41h)
; :80 F9 05 (cmp cl, 05h)
; :77 ?? (ja invalid) (130E)
; 			disp: 130E - 12FE = 10
; :80 C1 0A (add cl, 0Ah)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 F9 09 76 0D 8A C8 80 E9 41 80 F9 05 77 10 80 C1
```
So if the digit is in range of `0-9`, it skips to the code that
accumulates the result. Otherwise, it checks the `A-F` case and
jumps to the invalid handling. The last bit adds `0Ah` to the
value in the case that it's `A-F`, this biases `0` to `5` by `0A`
so that `0` maps to `A`, `1` to `B` and so on.

```machinecode
; accumulate: (RVA 0x1301)
; 501:C0 E2 04 (shl dl, 4)
; :0B D1 (or edx, ecx)
; :41 FF C8 (dec r8d)
; :74 ?? (jz @f) (130F)
; 			disp: 130F - 130B = 04
; :AC (lodsb)
; :EB ?? (jmp next_digit) (12EA)
;			disp: 12EA - 130E = DC
; invalid:
; :F9 (stc)
; @@: (RVA 0x130F)
; :8B C2 (mov eax, edx)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0A C0 E2 04 0B D1 41 FF C8 74 04 AC EB DC F9 8B

; 511:C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C2 C3 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
The accumulate section shifts whatever's in `edx` by `4` and then
`or`s the value into `edx`, setting the bottom 4 bits. Actually as
I write this, I realize the opcode I selected to encode `shl` is
actually the 8-bit version, I forgot to update the asm to: `shl
dl, 04h`. Made the `imm8` hex for good measure too :) Anyhow, once
the value is accumulated into `dl`, I `dec r8d` and check the zero
flag for the done condition, otherwise I load the next digit and
the loop repeats. So if either is invalid it'll jump down to the
`invalid:` spot which just uses `stc` to flip the carry flag and
then ultimately return. The `mov eax, edx` puts the result in the
desired register prior to returning. 

### Final Thoughts
At this point I do feel like things are getting easier but I do
need to remind myself to slow down and double check things even
when I'm confident. One little mistake can lead to a huge pain and
I want to avoid having to make hacky little patches as much as
possible. I'm getting better at looking up opcodes and whatnot--I
even remember a few of them now :) Anyways, all that's really left
is the write file handling. It's looking like I should have enough
space to fit that code in without having to add more raw data to
the `.text` section. Here's the [listing for day 14](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day14.hex).
