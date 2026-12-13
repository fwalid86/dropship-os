import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedData } from '../data/seedData';
import {
  classifyCampaignNode,
  classifyContentNode,
  classifyProductResearchNode,
  classifySupplierCandidateNode,
  computeGrowthFlowLiveCounts,
  GROWTH_FLOW_EDGES,
  GROWTH_FLOW_NODES,
  GROWTH_FLOW_SCENARIOS,
} from './growthFlowchart';

const seed = createSeedData();

test('all growth flowchart edges and scenarios reference valid node IDs', () => {
  const ids = new Set(GROWTH_FLOW_NODES.map((n) => n.id));
  for (const edge of GROWTH_FLOW_EDGES) {
    assert.ok(ids.has(edge.from), `Missing source node: ${edge.from}`);
    assert.ok(ids.has(edge.to), `Missing target node: ${edge.to}`);
  }
  for (const node of GROWTH_FLOW_NODES) {
    assert.ok(node.stageRef.trim().length > 0, `Missing stageRef on ${node.id}`);
    assert.ok(node.sopSteps.length >= 2, `Expected >=2 SOP steps on ${node.id}`);
  }
  for (const [key, scenario] of Object.entries(GROWTH_FLOW_SCENARIOS)) {
    assert.ok(ids.has(scenario.focusNode), `Invalid focusNode in ${key}`);
    for (const nodeId of scenario.path) {
      assert.ok(ids.has(nodeId), `Invalid path node ${nodeId} in ${key}`);
    }
  }
});

test('classifyProductResearchNode, classifySupplierCandidateNode, classifyContentNode, and classifyCampaignNode map records accurately', () => {
  const sampleRes = (seed.productResearches || [])[0];
  assert.ok(sampleRes);
  assert.equal(classifyProductResearchNode({ ...sampleRes, stage: 'IDEA' }), 'rp_radar');
  assert.equal(classifyProductResearchNode({ ...sampleRes, stage: 'DROPPED' }), 'rp_dropped');
  assert.equal(
    classifyProductResearchNode({ ...sampleRes, stage: 'WINNING' }),
    'pm_katalog_penawaran'
  );

  const sampleCand = (seed.supplierCandidates || [])[0];
  assert.ok(sampleCand);
  assert.equal(
    classifySupplierCandidateNode({ ...sampleCand, stage: 'REJECTED' }),
    'rs_rejected'
  );
  assert.equal(
    classifySupplierCandidateNode({ ...sampleCand, stage: 'VERIFIED_FIRST_HAND' }),
    'rs_verifikasi_sampel'
  );

  const sampleContent = seed.contents[0];
  assert.ok(sampleContent);
  assert.equal(classifyContentNode({ ...sampleContent, status: 'DRAFTED' }), 'kt_skrip_ai');
  assert.equal(
    classifyContentNode({ ...sampleContent, status: 'PUBLISHED' }),
    'kt_publikasi_organik'
  );

  const sampleCamp = seed.campaigns[0];
  assert.ok(sampleCamp);
  assert.equal(
    classifyCampaignNode({ ...sampleCamp, status: 'PAUSED', spent: 500_000, attributedRevenue: 400_000 }),
    'ik_cutloss_optimasi'
  );
  assert.equal(
    classifyCampaignNode({
      ...sampleCamp,
      status: 'ACTIVE',
      spent: 500_000,
      attributedRevenue: 2_500_000,
      conversions: 12,
    }),
    'ik_scaling_traffic'
  );
});

test('computeGrowthFlowLiveCounts aggregates all business growth entities cleanly', () => {
  const bizId = seed.activeBusinessId;
  const seedResearches = seed.productResearches || [];
  const seedCandidates = seed.supplierCandidates || [];
  const counts = computeGrowthFlowLiveCounts({
    productResearches: seedResearches.filter((r) => r.businessId === bizId),
    supplierCandidates: seedCandidates.filter((c) => c.businessId === bizId),
    products: seed.products.filter((p) => p.businessId === bizId),
    suppliers: seed.suppliers.filter((s) => s.businessId === bizId),
    contents: seed.contents.filter((c) => c.businessId === bizId),
    campaigns: seed.campaigns.filter((c) => c.businessId === bizId),
  });

  assert.equal(
    counts.researchCount,
    seedResearches.filter((r) => r.businessId === bizId).length
  );
  assert.equal(
    counts.activeCatalogCount,
    seed.products.filter((p) => p.businessId === bizId).length
  );
  assert.equal(
    counts.contentPipelineCount,
    seed.contents.filter((c) => c.businessId === bizId).length
  );
  assert.ok(counts.blendedRoas >= 0);
});
