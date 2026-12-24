import EstimatePanel from '../components/EstimatePanel.jsx'

export default function QuickEstimatePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-plum-800">Quick estimate</h1>
        <p className="text-sm text-ash-600">Estimate construction cost from a few numbers, without drawing a plot.</p>
      </div>
      <EstimatePanel candidate={null} />
    </div>
  )
}
