// Code colours from the app's tokens: ink on bg-deep, lime for keywords, the grade colours for the rest.
export default {
  plain: { color: '#efeee6', backgroundColor: '#0a0b09' },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: '#8f9085', fontStyle: 'italic' } },
    { types: ['punctuation', 'operator'], style: { color: '#c9c9bf' } },
    { types: ['keyword', 'builtin', 'important', 'atrule', 'selector'], style: { color: '#c6f24e' } },
    { types: ['string', 'char', 'attr-value', 'inserted'], style: { color: '#a3d670' } },
    { types: ['number', 'boolean', 'constant', 'symbol'], style: { color: '#f2a650' } },
    { types: ['function', 'class-name'], style: { color: '#9cc3e6' } },
    { types: ['property', 'tag', 'attr-name', 'variable', 'key'], style: { color: '#4fd6cf' } },
    { types: ['deleted'], style: { color: '#ff8077' } },
    { types: ['url', 'regex'], style: { color: '#e6cf7a' } },
  ],
}
