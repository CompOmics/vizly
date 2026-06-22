import type { Meta, StoryObj } from '@storybook/vue3'
import LinesChart from '../components/LinesChart.vue'
import { SAMPLE_BIO_PROPERTIES } from './sampleData'

const meta: Meta<typeof LinesChart> = {
    title: 'Components/LinesChart',
    component: LinesChart,
    tags: ['autodocs'],
    argTypes: {
        showXAxis: { control: 'boolean' },
    },
}

export default meta
type Story = StoryObj<typeof LinesChart>

export const Default: Story = {
    args: {
        bioProperties: SAMPLE_BIO_PROPERTIES,
        showXAxis:     false,
    },
}

export const WithXAxis: Story = {
    args: {
        bioProperties: SAMPLE_BIO_PROPERTIES,
        showXAxis:     true,
    },
}
