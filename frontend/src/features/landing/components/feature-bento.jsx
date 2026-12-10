export function FeatureBento({ features }) {
  return (
    <ul className="vault-bento">
      {features.map(({ title, description, Icon: icon }) => (
        <li key={title}>
          {createElement(icon, { size: 22, 'aria-hidden': true })}
          <h3>{title}</h3>
          <p>{description}</p>
        </li>
      ))}
    </ul>
  )
}
import { createElement } from 'react'

