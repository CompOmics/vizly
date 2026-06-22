// Synthetic 200 AA sequence (used across stories)
export const SAMPLE_SEQUENCE =
    'MTEYKLVVVGAGGVGKSALTIQLIQNHFVDEYDPTIEDSY' +
    'RKQVVIDGETCLLDILDTAGQEEYSAMRDQYMRTGEGFLL' +
    'CVFAINNTKSFEDIHHQRQEIKRVKDSEDVPMVLVGNKCD' +
    'LAARTVESRQAQDLARSYGIPYIETSAKTRQHVREVDRE' +
    'QKLISEEDLSGASAPAPQSPRPPRQSLLPRTPEQGSG'

export const SAMPLE_LENGTH = SAMPLE_SEQUENCE.length

// Modifications (PTMs along the sequence)
export const SAMPLE_MODIFICATIONS = [
    { modificationType: 'Post-translational', modificationName: 'Phosphoserine',  modifiedResidue: 'S', unimodModificationName: 'Phospho', source: 'UniProt', unimodId: '21', uniprotPosition: 17 },
    { modificationType: 'Post-translational', modificationName: 'Phosphothreonine', modifiedResidue: 'T', unimodModificationName: 'Phospho', source: 'PhosphoSitePlus', unimodId: '21', uniprotPosition: 35 },
    { modificationType: 'Chemical derivative', modificationName: 'Carbamidomethyl', modifiedResidue: 'C', unimodModificationName: 'Carbamidomethyl', source: 'MaxQuant', unimodId: '4', uniprotPosition: 51 },
    { modificationType: 'Artefact', modificationName: 'Oxidation', modifiedResidue: 'M', unimodModificationName: 'Oxidation', source: 'MaxQuant', unimodId: '35', uniprotPosition: 67 },
    { modificationType: 'Co-translational', modificationName: 'Acetyl', modifiedResidue: 'K', unimodModificationName: 'Acetyl', source: 'UniProt', unimodId: '1', uniprotPosition: 82 },
    { modificationType: 'Post-translational', modificationName: 'Ubiquitination', modifiedResidue: 'K', unimodModificationName: 'GlyGly', source: 'PhosphoSitePlus', unimodId: '121', uniprotPosition: 95 },
    { modificationType: 'N-linked glycosylation', modificationName: 'HexNAc', modifiedResidue: 'N', unimodModificationName: 'HexNAc', source: 'GlycoMod', unimodId: '43', uniprotPosition: 110 },
    { modificationType: 'Isotopic label', modificationName: 'SILAC heavy', modifiedResidue: 'K', unimodModificationName: 'Label:13C(6)15N(2)', source: 'PRIDE', unimodId: '259', uniprotPosition: 128 },
    { modificationType: 'AA substitution', modificationName: 'Deamidation', modifiedResidue: 'N', unimodModificationName: 'Deamidated', source: 'MaxQuant', unimodId: '7', uniprotPosition: 145 },
    { modificationType: 'Post-translational', modificationName: 'Methylation', modifiedResidue: 'R', unimodModificationName: 'Methyl', source: 'UniProt', unimodId: '34', uniprotPosition: 160 },
]

// Matrix-format modifications for DotMatrix
export const SAMPLE_MATRIX_MODIFICATIONS = SAMPLE_MODIFICATIONS.map(m => ({
    project_id:             m.unimodModificationName,
    position:               m.uniprotPosition,
    unimod_classification:  m.modificationType,
    unimod_name:            m.unimodModificationName,
    source:                 m.source,
    numberProjects:         Math.floor(Math.random() * 5) + 1,
    numberPeptidoforms:     Math.floor(Math.random() * 20) + 1,
}))

// Mutations for DotPlot
export const SAMPLE_MUTATIONS = [
    { mutation_position: 12,  wild_type: 'G', mutated_type: 'V', consequence: 'missense', clinical_significance: 'pathogenic' },
    { mutation_position: 12,  wild_type: 'G', mutated_type: 'D', consequence: 'missense', clinical_significance: 'pathogenic' },
    { mutation_position: 61,  wild_type: 'Q', mutated_type: 'H', consequence: 'missense', clinical_significance: 'pathogenic' },
    { mutation_position: 118, wild_type: 'A', mutated_type: 'T', consequence: 'missense', clinical_significance: 'VUS' },
    { mutation_position: 146, wild_type: 'A', mutated_type: 'V', consequence: 'missense', clinical_significance: 'benign' },
]

// Peptides for coverage plots
export const SAMPLE_PEPTIDES = [
    { peptide_sequence: 'MTEYKLVVVGAGGVGK', peptide_start: 1,   peptide_end: 16,  peptide_modification_position: 6,  peptide_modifications: [{ modification_position: 6,  unimod_name: 'Phospho' }], project_id: 'PXD001234', project_frequency: 3, usi_string: null },
    { peptide_sequence: 'LTIQLIQNHFVDEYD',  peptide_start: 12,  peptide_end: 26,  peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD001234', project_frequency: 1, usi_string: null },
    { peptide_sequence: 'PTIEDSY',           peptide_start: 30,  peptide_end: 36,  peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD005678', project_frequency: 2, usi_string: null },
    { peptide_sequence: 'RKQVVIDGETCLLDILD', peptide_start: 38,  peptide_end: 54,  peptide_modification_position: 15, peptide_modifications: [{ modification_position: 15, unimod_name: 'Carbamidomethyl' }], project_id: 'PXD005678', project_frequency: 4, usi_string: 'mzspec:PXD005678:file.mzML:scan:123:RKQVVIDGETCLLDI/2' },
    { peptide_sequence: 'TAGQEEYSAMR',      peptide_start: 57,  peptide_end: 67,  peptide_modification_position: 9,  peptide_modifications: [{ modification_position: 9,  unimod_name: 'Oxidation' }], project_id: 'PXD009012', project_frequency: 5, usi_string: null },
    { peptide_sequence: 'DQYMRTGEGFLL',     peptide_start: 68,  peptide_end: 79,  peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD009012', project_frequency: 2, usi_string: null },
    { peptide_sequence: 'CVFAINNTKSFEDIH',  peptide_start: 80,  peptide_end: 94,  peptide_modification_position: 9,  peptide_modifications: [{ modification_position: 9,  unimod_name: 'Phospho' }], project_id: 'PXD001234', project_frequency: 3, usi_string: null },
    { peptide_sequence: 'HQRQEIK',          peptide_start: 95,  peptide_end: 101, peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD005678', project_frequency: 1, usi_string: null },
    { peptide_sequence: 'RVKDSEDVPMVLVGN', peptide_start: 103, peptide_end: 117, peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD009012', project_frequency: 2, usi_string: null },
    { peptide_sequence: 'KCDLAARTVESRQAQDLAR', peptide_start: 118, peptide_end: 136, peptide_modification_position: null, peptide_modifications: [], project_id: 'PXD001234', project_frequency: 6, usi_string: null },
]

// Biophysical properties for LinesChart
export const SAMPLE_BIO_PROPERTIES = Array.from({ length: SAMPLE_LENGTH }, (_, i) => ({
    position: i + 1,
    residue: SAMPLE_SEQUENCE[i],
    secondary_structure: i % 10 < 3 ? 'H' : i % 10 < 6 ? 'E' : 'C',
    backbone_dynamics:      Math.max(0, Math.min(1, 0.4 + 0.3 * Math.sin(i / 15) + (Math.random() - 0.5) * 0.2)),
    disordered_propensity:  Math.max(0, Math.min(1, 0.3 + 0.4 * Math.cos(i / 20) + (Math.random() - 0.5) * 0.15)),
    early_folding:          Math.max(0, Math.min(1, 0.5 + 0.35 * Math.sin(i / 12 + 1) + (Math.random() - 0.5) * 0.1)),
}))
