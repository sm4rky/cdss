// Execute the repository's real scoring.ts without modifying or building api/.
const fs = require('fs');
const path = require('path');
const {createRequire} = require('module');
const vm = require('vm');
const apiRequire = createRequire(path.resolve(__dirname, '../../api/package.json'));
const ts = apiRequire('typescript');
const {Decimal} = apiRequire('@prisma/client/runtime/client');
const source = fs.readFileSync(path.resolve(__dirname, '../../api/src/assessments/scoring.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText;
const exported = {};
vm.runInNewContext(compiled, {
  exports: exported,
  require: (name) => name === '@/generated/prisma/client' ? {Prisma: {Decimal}} : apiRequire(name),
});
const cases = JSON.parse(fs.readFileSync(0, 'utf8'));
const results = cases.map(({model, formula, answers}) => {
  const execution = {
    calculatorVersion: {questions: model.questions, decisionOptions: model.decisionOptions},
    questionScoringRules: formula.questionRules.map(r => ({
      ...r, weight: new Decimal(r.weight),
      optionScoringRules: r.optionRules.map(o => ({...o, weight: new Decimal(o.weight)})),
    })),
    decisionScoringRules: formula.decisionRules.map(r => ({...r, minScore: new Decimal(r.minScore)})),
  };
  const result = exported.scoreAssessment(execution, exported.validateAnswers(execution, answers));
  return {score: result.score.toFixed(4), decisionOptionId: result.decision.id};
});
process.stdout.write(JSON.stringify(results));
