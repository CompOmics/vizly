import type { Meta, StoryObj } from '@storybook/vue3'
import DotPlot from '../components/DotPlot.vue'
import { SAMPLE_SEQUENCE, SAMPLE_MUTATIONS } from './sampleData'

const meta: Meta<typeof DotPlot> = {
    title: 'Components/DotPlot',
    component: DotPlot,
    tags: ['autodocs'],
    argTypes: {
        showXAxis:    { control: 'boolean' },
        colorByField: { control: 'text' },
    },
}

export default meta
type Story = StoryObj<typeof DotPlot>

export const Default: Story = {
    args: {
        sequence:  SAMPLE_SEQUENCE,
        mutations: SAMPLE_MUTATIONS,
        showXAxis: false,
    },
}

export const ColorByClinicalSignificance: Story = {
    args: {
        sequence:     SAMPLE_SEQUENCE,
        mutations:    SAMPLE_MUTATIONS,
        showXAxis:    false,
        colorByField: 'clinical_significance',
        colorMap: {
            pathogenic: '#c0392b',
            VUS:        '#f39c12',
            benign:     '#27ae60',
        },
    },
}

export const WithXAxis: Story = {
    args: {
        sequence:  SAMPLE_SEQUENCE,
        mutations: SAMPLE_MUTATIONS,
        showXAxis: true,
    },
}
