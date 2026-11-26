import type { Meta, StoryObj } from '@storybook/vue3'
import StackedDotPlot from '../components/StackedDotPlot.vue'
import { defaultModificationColors } from '../utils/modificationColors'
import { SAMPLE_SEQUENCE, SAMPLE_MODIFICATIONS } from './sampleData'

const meta: Meta<typeof StackedDotPlot> = {
    title: 'Components/StackedDotPlot',
    component: StackedDotPlot,
    tags: ['autodocs'],
    argTypes: {
        showXAxis: { control: 'boolean' },
    },
}

export default meta
type Story = StoryObj<typeof StackedDotPlot>

const modifications = SAMPLE_MODIFICATIONS.map(m => ({
    modificationType:       m.modificationType,
    modificationName:       m.modificationName,
    modifiedResidue:        m.modifiedResidue,
    unimodModificationName: m.unimodModificationName,
    source:                 m.source,
    unimodId:               m.unimodId,
    uniprotPosition:        m.uniprotPosition,
    peptides:               [],
}))

export const Default: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        modifications,
        modificationColors: defaultModificationColors,
        showXAxis:          false,
    },
}

export const WithXAxis: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        modifications,
        modificationColors: defaultModificationColors,
        showXAxis:          true,
    },
}

// 60 modifications stacked at a single position — exercises the dynamic plot
// height, which used to clip stacks deeper than ~40 items at a fixed 500px.
const denseStackModifications = [
    ...modifications,
    ...Array.from({ length: 60 }, (_, i) => ({
        modificationType:       'Post-translational',
        modificationName:       `Synthetic mod ${i}`,
        modifiedResidue:        'S',
        unimodModificationName: `SyntheticMod${i}`,
        source:                 'Synthetic',
        unimodId:               String(1000 + i),
        uniprotPosition:        75,
        peptides:               [],
    })),
]

export const ManyModificationsAtOnePosition: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        modifications:      denseStackModifications,
        modificationColors: defaultModificationColors,
        showXAxis:          false,
    },
}

export const CustomColors: Story = {
    args: {
        sequence:    SAMPLE_SEQUENCE,
        modifications,
        modificationColors: {
            'Post-translational':  '#e63946',
            'Chemical derivative': '#2a9d8f',
            'Artefact':            '#264653',
            'Co-translational':    '#e9c46a',
            'N-linked glycosylation': '#f4a261',
            'Isotopic label':      '#a8dadc',
            'AA substitution':     '#457b9d',
        },
        showXAxis: false,
    },
}
