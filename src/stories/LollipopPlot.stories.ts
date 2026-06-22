import type { Meta, StoryObj } from '@storybook/vue3'
import LollipopPlot from '../components/LollipopPlot.vue'
import { SAMPLE_SEQUENCE, SAMPLE_MODIFICATIONS } from './sampleData'

const meta: Meta<typeof LollipopPlot> = {
    title: 'Components/LollipopPlot',
    component: LollipopPlot,
    tags: ['autodocs'],
    argTypes: {
        xAxisLabel:  { control: 'text' },
        showCompass: { control: 'boolean' },
    },
}

export default meta
type Story = StoryObj<typeof LollipopPlot>

const points = SAMPLE_MODIFICATIONS.map(m => ({
    position:          m.uniprotPosition,
    modification:      m.unimodModificationName,
    modification_type: m.modificationType,
    source:            m.source,
}))

export const Default: Story = {
    args: {
        sequence:    SAMPLE_SEQUENCE,
        points,
        xAxisLabel:  'Protein sequence position',
        pointColor:  '#374151',
        showCompass: true,
    },
}

export const ColorByType: Story = {
    args: {
        sequence:   SAMPLE_SEQUENCE,
        points,
        xAxisLabel: 'Protein sequence position',
        pointColor: (d: any) => {
            const colors: Record<string, string> = {
                'Post-translational':      '#e63946',
                'Chemical derivative':     '#2a9d8f',
                'Artefact':                '#264653',
                'Co-translational':        '#e9c46a',
                'N-linked glycosylation':  '#f4a261',
                'Isotopic label':          '#a8dadc',
                'AA substitution':         '#457b9d',
            }
            return colors[d.modification_type] ?? '#374151'
        },
        showCompass: true,
    },
}

export const NoCompass: Story = {
    args: {
        sequence:    SAMPLE_SEQUENCE,
        points,
        xAxisLabel:  'Position',
        pointColor:  '#0095a8',
        showCompass: false,
    },
}

export const PositionAxisOnly: Story = {
    args: {
        sequence:       null,
        sequenceLength: 500,
        points:         points.map(p => ({ ...p, position: p.position * 3 })),
        xAxisLabel:     'Genomic position',
        pointColor:     '#6366f1',
        showCompass:    true,
    },
}
