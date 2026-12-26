import {Shapes} from "lucide-react";

export function Welcome({openExample}: {openExample:()=>void}) {
  return (
    <div className="welcome">
      <svg
        className="plane"
        viewBox="0 0 284 146"
        aria-hidden="true"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M18 107C56 125 101 118 97 93C93 68 52 89 77 113Q105 141 149 90"
          stroke="#9480fa"
          strokeWidth="2.6"
          strokeDasharray="5 7"
        />
        <path d="m98 58 119-37-47 94-20-29-17 11-4-22z" fill="#e8e2ff" />
        <g stroke="#382479" strokeWidth="3.2">
          <path d="M97 54Q152 34 217 18L171 109 151 80 131 95 130 70Z" fill="#c9beff" />
          <path d="m97 54 33 16 87-52Q161 32 97 54Z" fill="#b1a1ff" />
          <path d="M217 18 131 70V95L143 74Z" fill="#f4f0ff" />
          <path d="M131 95 151 81 143 74Z" fill="#5744bf" />
          <path d="M217 18Q196 65 171 109L143 74Z" fill="#896bfa" />
        </g>
        <path d="m155 73 27-22M117 54l29-10" stroke="white" strokeWidth="2.7" />
        <g strokeWidth="2.4">
          <path
            d="M72 26q1 14 14 15-13 1-14 14-2-13-14-14 12-2 14-15Z"
            stroke="#d9942b"
            fill="#ffda72"
          />
          <path
            d="M218 82q2 10 11 11-10 1-11 11-1-10-10-11 9-2 10-11Z"
            stroke="#179d8f"
            fill="#70e4c9"
          />
          <path d="m230 35 12-7m-14-3 6-12m2 32 12-1" stroke="#8368ec" strokeWidth="3" />
          <path d="m104 18 7 6m-5 1 4-9" stroke="#a692ff" />
        </g>
      </svg>
      <h1>What's on your mind?</h1>
      <p>
        Pick a tool above or press <kbd>P</kbd> to draw.
      </p>
      <button onClick={openExample}>
        <Shapes size={17} />
        Open example
      </button>
      <div className="credit">
        Made by Krishnaraj Irkal ·{" "}
        <a href="https://github.com/Krishnaraj-Irkal" target="_blank" rel="noreferrer">GitHub</a>{" "}
        <a href="https://www.linkedin.com/in/krishnaraj-irkal/" target="_blank" rel="noreferrer">LinkedIn</a>
      </div>
    </div>
  )
}