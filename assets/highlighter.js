// Lightweight, zero-dependency, 100% offline syntax highlighter for Java, SQL, XML/HTML & Shell

const JAVA_KEYWORDS = new Set([
  'abstract','assert','boolean','break','byte','case','catch','char','class','const','continue',
  'default','do','double','else','enum','extends','final','finally','float','for','goto','if',
  'implements','import','instanceof','int','interface','long','native','new','package','private',
  'protected','public','return','short','static','strictfp','super','switch','synchronized','this',
  'throw','throws','transient','try','void','volatile','while','var','record','sealed','permits',
  'non-sealed','yield','when','module','open','requires','exports','opens','to','uses','provides','with'
]);

const JAVA_LITERALS = new Set(['true','false','null']);

const SQL_KEYWORDS = new Set([
  'SELECT','FROM','WHERE','INSERT','INTO','VALUES','UPDATE','SET','DELETE','CREATE','TABLE',
  'ALTER','DROP','DATABASE','USE','SHOW','DESCRIBE','DESC','ASC','AS','AND','OR','NOT','NULL',
  'IS','IN','BETWEEN','LIKE','LIMIT','OFFSET','ORDER','BY','GROUP','HAVING','JOIN','INNER',
  'LEFT','RIGHT','FULL','OUTER','CROSS','ON','DISTINCT','UNION','ALL','EXISTS','CASE','WHEN',
  'THEN','ELSE','END','PRIMARY','KEY','FOREIGN','REFERENCES','UNIQUE','CHECK','DEFAULT','AUTO_INCREMENT',
  'CONSTRAINT','INDEX','VIEW','TRIGGER','PROCEDURE','FUNCTION','COMMIT','ROLLBACK','TRANSACTION',
  'START','BEGIN','TRUNCATE','RENAME','ADD','MODIFY','COLUMN','IF','CASCADE','RESTRICT','DECIMAL',
  'VARCHAR','CHAR','INT','INTEGER','BIGINT','SMALLINT','TINYINT','BOOLEAN','BOOL','DATE','TIME',
  'DATETIME','TIMESTAMP','YEAR','TEXT','ENUM','FLOAT','DOUBLE','NUMERIC','UNSIGNED','ZEROFILL',
  'CURRENT_TIMESTAMP','CURRENT_DATE','COMMENT','ENGINE','CHARSET','COLLATE','EXPLAIN','COUNT',
  'SUM','AVG','MIN','MAX','COALESCE','IFNULL','CONCAT','UPPER','LOWER','LENGTH','NOW','CURDATE',
  'DATEDIFF','ROUND','CAST','SUBSTRING','TRIM','YEAR','MONTH','DAY','TRUE','FALSE','REPLACE','IGNORE'
]);

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightJava(code) {
  const tokenRe = /("""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\/|@[A-Za-z_]\w*|\b\d+(?:_\d+)*(?:\.\d+(?:_\d+)*)?(?:[eE][+-]?\d+)?[fFdDlL]?\b|\b0[xX][0-9a-fA-F_]+[lL]?\b|\b0[bB][01_]+[lL]?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('//') || tok.startsWith('/*')) {
      out += `<span class="tok-comment">${esc(tok)}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out += `<span class="tok-string">${esc(tok)}</span>`;
    } else if (tok.startsWith('@')) {
      out += `<span class="tok-annot">${esc(tok)}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="tok-number">${esc(tok)}</span>`;
    } else if (JAVA_KEYWORDS.has(tok)) {
      out += `<span class="tok-keyword">${esc(tok)}</span>`;
    } else if (JAVA_LITERALS.has(tok)) {
      out += `<span class="tok-literal">${esc(tok)}</span>`;
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      out += `<span class="tok-type">${esc(tok)}</span>`;
    } else {
      // Check if followed by "(" -> method call
      const nextCh = code[tokenRe.lastIndex];
      if (nextCh === '(') {
        out += `<span class="tok-fn">${esc(tok)}</span>`;
      } else {
        out += esc(tok);
      }
    }
    last = tokenRe.lastIndex;
  }
  out += esc(code.slice(last));
  return out;
}

function highlightSql(code) {
  const tokenRe = /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|\\.|[^'\\])*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('--') || tok.startsWith('/*')) {
      out += `<span class="tok-comment">${esc(tok)}</span>`;
    } else if (tok.startsWith("'")) {
      out += `<span class="tok-string">${esc(tok)}</span>`;
    } else if (tok.startsWith('`')) {
      out += `<span class="tok-type">${esc(tok)}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="tok-number">${esc(tok)}</span>`;
    } else if (SQL_KEYWORDS.has(tok.toUpperCase())) {
      out += `<span class="tok-keyword">${esc(tok)}</span>`;
    } else {
      const nextCh = code[tokenRe.lastIndex];
      if (nextCh === '(') out += `<span class="tok-fn">${esc(tok)}</span>`;
      else out += esc(tok);
    }
    last = tokenRe.lastIndex;
  }
  out += esc(code.slice(last));
  return out;
}

function highlightXml(code) {
  const tokenRe = /(<!--[\s\S]*?-->|<\/?[A-Za-z][\w:.-]*|\/?>|"(?:\\.|[^"\\])*"|\b[A-Za-z_:][\w:.-]*(?==))/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('<!--')) out += `<span class="tok-comment">${esc(tok)}</span>`;
    else if (tok.startsWith('"')) out += `<span class="tok-string">${esc(tok)}</span>`;
    else if (tok.startsWith('<') || tok === '>' || tok === '/>') out += `<span class="tok-keyword">${esc(tok)}</span>`;
    else out += `<span class="tok-type">${esc(tok)}</span>`;
    last = tokenRe.lastIndex;
  }
  out += esc(code.slice(last));
  return out;
}

function highlightBash(code) {
  const tokenRe = /(#[^\n]*|"(?:\\.|[^"\\])*"|'[^']*'|\s--?[A-Za-z0-9-]+|\$[A-Za-z_][A-Za-z0-9_]*)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('#')) out += `<span class="tok-comment">${esc(tok)}</span>`;
    else if (tok.startsWith('"') || tok.startsWith("'")) out += `<span class="tok-string">${esc(tok)}</span>`;
    else if (tok.startsWith('$')) out += `<span class="tok-type">${esc(tok)}</span>`;
    else out += `<span class="tok-keyword">${esc(tok)}</span>`;
    last = tokenRe.lastIndex;
  }
  out += esc(code.slice(last));
  return out;
}

export function highlightCode(rawCode, lang = 'plaintext') {
  const l = (lang || 'plaintext').toLowerCase();
  if (l === 'java' || l === 'js' || l === 'javascript' || l === 'ts') return highlightJava(rawCode);
  if (l === 'sql' || l === 'mysql') return highlightSql(rawCode);
  if (l === 'xml' || l === 'html' || l === 'maven') return highlightXml(rawCode);
  if (l === 'bash' || l === 'sh' || l === 'shell' || l === 'console') return highlightBash(rawCode);
  return esc(rawCode);
}

export function formatLangLabel(lang = 'plaintext') {
  const map = {
    java: 'Java',
    sql: 'SQL',
    mysql: 'MySQL',
    xml: 'XML',
    html: 'HTML',
    bash: 'Shell',
    sh: 'Shell',
    shell: 'Shell',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    properties: 'Properties',
    plaintext: 'Text',
    text: 'Text',
    output: 'Output',
  };
  return map[(lang || '').toLowerCase()] || (lang || 'Text').toUpperCase();
}
