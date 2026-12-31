// Entry point so that `node --test tests/` runs every suite on Node 21+ (which no longer
// expands a bare directory). Each suite registers its tests when imported.
import './parser-edge.test.mjs';
import './samples.test.mjs';
import './ics.test.mjs';
import './grade-model.test.mjs';
import './ask.test.mjs';
import './lines.test.mjs';
