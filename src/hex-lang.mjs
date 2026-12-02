// Adds simple highlighting for machine code hex with comments.
//
export default {
  name: 'machinecode',
  scopeName: 'source.machinecode',
  aliases: ['hexdump'],
  patterns: [
    { include: '#comment' },
    { include: '#offset' },
    { include: '#zero' },
    { include: '#byte' },
  ],
  repository: {
    comment: { 
      match: ';.*$', 
      name: 'comment.line.semicolon.hex' 
    },
    offset: { 
      match: '^\\s*[0-9A-Fa-f]{2,}:', 
      name: 'entity.name.tag.hex' 
    },
    zero: { 
      match: '\\b00\\b', 
      name: 'comment.zero.hex' 
    },
    byte: { 
      match: '\\b[0-9A-Fa-f]{2}\\b', 
      name: 'constant.numeric.hex.hex' 
    },
  }
}
