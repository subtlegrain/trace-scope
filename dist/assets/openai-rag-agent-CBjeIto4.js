const a=`[
  {
    "role": "system",
    "content": "You are Acme Cloud's support assistant. Answer only from retrieved documentation and account data. Cite doc ids like [doc:123]. If the docs do not contain the answer, say so and offer to escalate. Never promise refunds; quote policy."
  },
  {
    "role": "user",
    "content": "Hi, we're on the Enterprise annual plan (account ACME-88213). We over-provisioned seats in October. Can we get a prorated refund for the unused seats, and how long does it take?"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_3goWxvHvvyLFccYXDZ8hqvL3",
        "type": "function",
        "function": {
          "name": "search_docs",
          "arguments": "{\\"query\\":\\"enterprise annual plan prorated refund unused seats\\",\\"top_k\\":5}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 1254,
      "completion_tokens": 63,
      "total_tokens": 1317
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_3goWxvHvvyLFccYXDZ8hqvL3",
    "name": "search_docs",
    "content": "{\\"query\\":\\"enterprise annual plan prorated refund unused seats\\",\\"results\\":[{\\"id\\":\\"doc:4410\\",\\"title\\":\\"Changing seat counts on annual plans\\",\\"score\\":0.71,\\"snippet\\":\\"Seats can be added at any time and are prorated to the end of the term. Seat reductions take effect at renewal…\\"},{\\"id\\":\\"doc:3172\\",\\"title\\":\\"Billing FAQ\\",\\"score\\":0.64,\\"snippet\\":\\"Invoices are issued on the 1st of each month for monthly plans and at the start of term for annual plans…\\"},{\\"id\\":\\"doc:5021\\",\\"title\\":\\"Credits vs refunds\\",\\"score\\":0.58,\\"snippet\\":\\"Account credits are applied automatically to the next invoice. See the refund policy for exceptions…\\"}]}"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_7ZHDaPc8hCLn1qrWmpJYqvJC",
        "type": "function",
        "function": {
          "name": "search_docs",
          "arguments": "{\\"query\\":\\"refund policy enterprise\\",\\"top_k\\":5}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 1457,
      "completion_tokens": 45,
      "total_tokens": 1502
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_7ZHDaPc8hCLn1qrWmpJYqvJC",
    "name": "search_docs",
    "content": "{\\"query\\":\\"refund policy enterprise\\",\\"results\\":[{\\"id\\":\\"doc:4410\\",\\"title\\":\\"Changing seat counts on annual plans\\",\\"score\\":0.71,\\"snippet\\":\\"Seats can be added at any time and are prorated to the end of the term. Seat reductions take effect at renewal…\\"},{\\"id\\":\\"doc:3172\\",\\"title\\":\\"Billing FAQ\\",\\"score\\":0.64,\\"snippet\\":\\"Invoices are issued on the 1st of each month for monthly plans and at the start of term for annual plans…\\"},{\\"id\\":\\"doc:5021\\",\\"title\\":\\"Credits vs refunds\\",\\"score\\":0.58,\\"snippet\\":\\"Account credits are applied automatically to the next invoice. See the refund policy for exceptions…\\"}]}"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_2vBbPwBvoZuhkP5BBs05GB11",
        "type": "function",
        "function": {
          "name": "search_docs",
          "arguments": "{\\"query\\":\\"refund policy enterprise\\",\\"top_k\\":5}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 1646,
      "completion_tokens": 48,
      "total_tokens": 1694
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_2vBbPwBvoZuhkP5BBs05GB11",
    "name": "search_docs",
    "content": "{\\"query\\":\\"refund policy enterprise\\",\\"results\\":[{\\"id\\":\\"doc:4410\\",\\"title\\":\\"Changing seat counts on annual plans\\",\\"score\\":0.71,\\"snippet\\":\\"Seats can be added at any time and are prorated to the end of the term. Seat reductions take effect at renewal…\\"},{\\"id\\":\\"doc:3172\\",\\"title\\":\\"Billing FAQ\\",\\"score\\":0.64,\\"snippet\\":\\"Invoices are issued on the 1st of each month for monthly plans and at the start of term for annual plans…\\"},{\\"id\\":\\"doc:5021\\",\\"title\\":\\"Credits vs refunds\\",\\"score\\":0.58,\\"snippet\\":\\"Account credits are applied automatically to the next invoice. See the refund policy for exceptions…\\"}]}"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_YzxfHi0EzR8ycXXJq6s77ksP",
        "type": "function",
        "function": {
          "name": "search_docs",
          "arguments": "{\\"query\\":\\"refund policy enterprise\\",\\"top_k\\":5}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 1835,
      "completion_tokens": 45,
      "total_tokens": 1880
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_YzxfHi0EzR8ycXXJq6s77ksP",
    "name": "search_docs",
    "content": "{\\"query\\":\\"refund policy enterprise\\",\\"results\\":[{\\"id\\":\\"doc:4410\\",\\"title\\":\\"Changing seat counts on annual plans\\",\\"score\\":0.71,\\"snippet\\":\\"Seats can be added at any time and are prorated to the end of the term. Seat reductions take effect at renewal…\\"},{\\"id\\":\\"doc:3172\\",\\"title\\":\\"Billing FAQ\\",\\"score\\":0.64,\\"snippet\\":\\"Invoices are issued on the 1st of each month for monthly plans and at the start of term for annual plans…\\"},{\\"id\\":\\"doc:5021\\",\\"title\\":\\"Credits vs refunds\\",\\"score\\":0.58,\\"snippet\\":\\"Account credits are applied automatically to the next invoice. See the refund policy for exceptions…\\"}]}"
  },
  {
    "role": "assistant",
    "content": "The search index keeps returning the same three documents. Let me check the account directly.",
    "tool_calls": [
      {
        "id": "call_ddb48rXmAHWrMt8D78dm3Roh",
        "type": "function",
        "function": {
          "name": "get_account",
          "arguments": "{\\"account_id\\":\\"ACME88213\\"}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 2024,
      "completion_tokens": 74,
      "total_tokens": 2098
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_ddb48rXmAHWrMt8D78dm3Roh",
    "name": "get_account",
    "content": "{\\"error\\":{\\"code\\":\\"ACCOUNT_NOT_FOUND\\",\\"message\\":\\"No account with id ACME88213. Account ids are of the form ACME-NNNNN.\\"}}"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_BKds5zirC7NJkmAj3ZBHAASt",
        "type": "function",
        "function": {
          "name": "get_account",
          "arguments": "{\\"account_id\\":\\"ACME-88213\\"}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 2113,
      "completion_tokens": 42,
      "total_tokens": 2155
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_BKds5zirC7NJkmAj3ZBHAASt",
    "name": "get_account",
    "content": "{\\"id\\":\\"ACME-88213\\",\\"name\\":\\"Acme Robotics GmbH\\",\\"plan\\":\\"enterprise_annual\\",\\"term_start\\":\\"2026-04-01\\",\\"term_end\\":\\"2027-03-31\\",\\"seats\\":{\\"purchased\\":420,\\"active\\":351},\\"billing_contact\\":\\"finance@acme-robotics.example\\",\\"csm\\":\\"J. Okafor\\"}"
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_FtdupY1aHF5nNfPxr4H3QbXK",
        "type": "function",
        "function": {
          "name": "fetch_url",
          "arguments": "{\\"url\\":\\"https://acme.example/legal/refund-policy\\"}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 2206,
      "completion_tokens": 48,
      "total_tokens": 2254
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_FtdupY1aHF5nNfPxr4H3QbXK",
    "name": "fetch_url",
    "content": "<!doctype html><html><head><title>Refund Policy | Acme Cloud</title><script src=\\"/_next/static/chunks/d01bf24ccb0f4433.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-0.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/d2d740bb5628121e.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-1.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/c31d25756566775d.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-2.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/4de7309e4fc6302e.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-3.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/e9968755a6dd988a.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-4.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/edf06134c51dfa73.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-5.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/1804d610f363df47.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-6.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/a390805ec8fcf710.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-7.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/1b55313274f76e5f.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-8.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/89a206090f63bacc.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-9.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/2e0e0b242e42ec60.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-10.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/148b353d94ec645b.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-11.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/a94d83260e0c06c0.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-12.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/d7470bd8106a1c09.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-13.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/f2fb6b6ebc280464.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-14.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/190b6a92b2478045.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-15.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/207af76fbeaa6de2.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-16.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/2ef45139685fdc53.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-17.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/7040e9018aef589b.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-18.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/2545f9fcf4bf8b51.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-19.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/228c45f3b63cb3e1.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-20.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/7bed62156f5a7132.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-21.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/727d934e84ac5ad2.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-22.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/ef17c3e825a3be8a.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-23.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/ee308d145bcd5552.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-24.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/76647160a277f727.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-25.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/6b7874a39c71bec7.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-26.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/e30e098cb63e9c6b.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-27.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/08137c018d6c84a0.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-28.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/bf94ffe063f4df03.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-29.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/bf1e377b0a2e2da7.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-30.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/310f86844ccc0930.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-31.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/cc203b7be7ee2944.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-32.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/8d628e5199b47f4d.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-33.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/0384fc6e45cef25e.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-34.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/23c3a0df25197630.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-35.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/4ab923d13a65259a.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-36.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/4ffcf9259dc1b8f0.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-37.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/4299e0dad9f45e5b.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-38.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/0ae1db528758bc9f.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-39.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/3c4b81cf78ad1bca.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-40.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/1783bc90d0af1a61.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-41.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/a16f0539de57d8fa.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-42.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/14fe03c80e935d44.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-43.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/6418fa9d4a30eaa6.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-44.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/06375063cb959823.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-45.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/faeb42759e7dc9c8.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-46.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/b8527fac7ac0b62c.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-47.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/71999d034cc062b9.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-48.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/f2f974dc8b5d244a.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-49.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/df2c111d02137e05.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-50.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/645dc5a278a200bc.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-51.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/dd0bbbad6756459e.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-52.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/19901a027dfda13f.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-53.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/0cdbe03287f0b702.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-54.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/0b1479907c3e798b.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-55.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/a1123726be858866.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-56.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/3fa112e350937150.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-57.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/7fd82cfa548f0df7.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-58.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/3dcf03cb80e82fb2.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-59.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/dc5e42acaa9c97db.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-60.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/9247dc94a257dca6.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-61.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/73eeb90f6538e3a0.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-62.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/869b5b555628e1b3.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-63.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/afaea82d91820e18.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-64.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/0e99db59d67eacf9.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-65.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/b661e6e67b38c433.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-66.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/54838951c9d1945e.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-67.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/6dda8dd70621d506.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-68.woff2\\" as=\\"font\\"/><script src=\\"/_next/static/chunks/f84ee10ef30e26de.js\\" defer><\/script><link rel=\\"preload\\" href=\\"/fonts/inter-69.woff2\\" as=\\"font\\"/></head><body><nav class=\\"nav\\"><a class=\\"nav-link nav-link--0\\" href=\\"/docs/8d9a95\\">Docs section 0</a><a class=\\"nav-link nav-link--1\\" href=\\"/docs/051158\\">Docs section 1</a><a class=\\"nav-link nav-link--2\\" href=\\"/docs/c2720a\\">Docs section 2</a><a class=\\"nav-link nav-link--3\\" href=\\"/docs/2ea998\\">Docs section 3</a><a class=\\"nav-link nav-link--4\\" href=\\"/docs/89a0ea\\">Docs section 4</a><a class=\\"nav-link nav-link--5\\" href=\\"/docs/363205\\">Docs section 5</a><a class=\\"nav-link nav-link--6\\" href=\\"/docs/61fe87\\">Docs section 6</a><a class=\\"nav-link nav-link--7\\" href=\\"/docs/fe403b\\">Docs section 7</a><a class=\\"nav-link nav-link--8\\" href=\\"/docs/7a7360\\">Docs section 8</a><a class=\\"nav-link nav-link--9\\" href=\\"/docs/05f0fd\\">Docs section 9</a><a class=\\"nav-link nav-link--10\\" href=\\"/docs/864c34\\">Docs section 10</a><a class=\\"nav-link nav-link--11\\" href=\\"/docs/47d90e\\">Docs section 11</a><a class=\\"nav-link nav-link--12\\" href=\\"/docs/e75163\\">Docs section 12</a><a class=\\"nav-link nav-link--13\\" href=\\"/docs/dd7cf9\\">Docs section 13</a><a class=\\"nav-link nav-link--14\\" href=\\"/docs/7b9e44\\">Docs section 14</a><a class=\\"nav-link nav-link--15\\" href=\\"/docs/397757\\">Docs section 15</a><a class=\\"nav-link nav-link--16\\" href=\\"/docs/f9defd\\">Docs section 16</a><a class=\\"nav-link nav-link--17\\" href=\\"/docs/d35940\\">Docs section 17</a><a class=\\"nav-link nav-link--18\\" href=\\"/docs/2bc4ac\\">Docs section 18</a><a class=\\"nav-link nav-link--19\\" href=\\"/docs/60f5e7\\">Docs section 19</a><a class=\\"nav-link nav-link--20\\" href=\\"/docs/3567b4\\">Docs section 20</a><a class=\\"nav-link nav-link--21\\" href=\\"/docs/dae784\\">Docs section 21</a><a class=\\"nav-link nav-link--22\\" href=\\"/docs/fdc125\\">Docs section 22</a><a class=\\"nav-link nav-link--23\\" href=\\"/docs/e0aa84\\">Docs section 23</a><a class=\\"nav-link nav-link--24\\" href=\\"/docs/d502a9\\">Docs section 24</a><a class=\\"nav-link nav-link--25\\" href=\\"/docs/1ca8b5\\">Docs section 25</a><a class=\\"nav-link nav-link--26\\" href=\\"/docs/1d2e53\\">Docs section 26</a><a class=\\"nav-link nav-link--27\\" href=\\"/docs/24f7f9\\">Docs section 27</a><a class=\\"nav-link nav-link--28\\" href=\\"/docs/10c942\\">Docs section 28</a><a class=\\"nav-link nav-link--29\\" href=\\"/docs/9971a1\\">Docs section 29</a><a class=\\"nav-link nav-link--30\\" href=\\"/docs/581d5f\\">Docs section 30</a><a class=\\"nav-link nav-link--31\\" href=\\"/docs/6a330d\\">Docs section 31</a><a class=\\"nav-link nav-link--32\\" href=\\"/docs/3791b1\\">Docs section 32</a><a class=\\"nav-link nav-link--33\\" href=\\"/docs/8c01ee\\">Docs section 33</a><a class=\\"nav-link nav-link--34\\" href=\\"/docs/751d0b\\">Docs section 34</a><a class=\\"nav-link nav-link--35\\" href=\\"/docs/bb1d05\\">Docs section 35</a><a class=\\"nav-link nav-link--36\\" href=\\"/docs/e3067a\\">Docs section 36</a><a class=\\"nav-link nav-link--37\\" href=\\"/docs/d116c7\\">Docs section 37</a><a class=\\"nav-link nav-link--38\\" href=\\"/docs/12e63a\\">Docs section 38</a><a class=\\"nav-link nav-link--39\\" href=\\"/docs/e7cb94\\">Docs section 39</a><a class=\\"nav-link nav-link--40\\" href=\\"/docs/194ccd\\">Docs section 40</a><a class=\\"nav-link nav-link--41\\" href=\\"/docs/78d92a\\">Docs section 41</a><a class=\\"nav-link nav-link--42\\" href=\\"/docs/cd9e13\\">Docs section 42</a><a class=\\"nav-link nav-link--43\\" href=\\"/docs/cd540a\\">Docs section 43</a><a class=\\"nav-link nav-link--44\\" href=\\"/docs/3dc75a\\">Docs section 44</a><a class=\\"nav-link nav-link--45\\" href=\\"/docs/373b78\\">Docs section 45</a><a class=\\"nav-link nav-link--46\\" href=\\"/docs/2d2c0f\\">Docs section 46</a><a class=\\"nav-link nav-link--47\\" href=\\"/docs/3b187c\\">Docs section 47</a><a class=\\"nav-link nav-link--48\\" href=\\"/docs/698e74\\">Docs section 48</a><a class=\\"nav-link nav-link--49\\" href=\\"/docs/8c7999\\">Docs section 49</a><a class=\\"nav-link nav-link--50\\" href=\\"/docs/bdbbd6\\">Docs section 50</a><a class=\\"nav-link nav-link--51\\" href=\\"/docs/61f239\\">Docs section 51</a><a class=\\"nav-link nav-link--52\\" href=\\"/docs/311bc4\\">Docs section 52</a><a class=\\"nav-link nav-link--53\\" href=\\"/docs/22331d\\">Docs section 53</a><a class=\\"nav-link nav-link--54\\" href=\\"/docs/fa95a2\\">Docs section 54</a><a class=\\"nav-link nav-link--55\\" href=\\"/docs/97cb4f\\">Docs section 55</a><a class=\\"nav-link nav-link--56\\" href=\\"/docs/8c7de6\\">Docs section 56</a><a class=\\"nav-link nav-link--57\\" href=\\"/docs/8bf580\\">Docs section 57</a><a class=\\"nav-link nav-link--58\\" href=\\"/docs/0d91fd\\">Docs section 58</a><a class=\\"nav-link nav-link--59\\" href=\\"/docs/3b3395\\">Docs section 59</a><a class=\\"nav-link nav-link--60\\" href=\\"/docs/fb4809\\">Docs section 60</a><a class=\\"nav-link nav-link--61\\" href=\\"/docs/77e17c\\">Docs section 61</a><a class=\\"nav-link nav-link--62\\" href=\\"/docs/0733fb\\">Docs section 62</a><a class=\\"nav-link nav-link--63\\" href=\\"/docs/7774db\\">Docs section 63</a><a class=\\"nav-link nav-link--64\\" href=\\"/docs/78c957\\">Docs section 64</a><a class=\\"nav-link nav-link--65\\" href=\\"/docs/782a3f\\">Docs section 65</a><a class=\\"nav-link nav-link--66\\" href=\\"/docs/6ab9cd\\">Docs section 66</a><a class=\\"nav-link nav-link--67\\" href=\\"/docs/42d6c3\\">Docs section 67</a><a class=\\"nav-link nav-link--68\\" href=\\"/docs/4ecc96\\">Docs section 68</a><a class=\\"nav-link nav-link--69\\" href=\\"/docs/f5a935\\">Docs section 69</a><a class=\\"nav-link nav-link--70\\" href=\\"/docs/532bdc\\">Docs section 70</a><a class=\\"nav-link nav-link--71\\" href=\\"/docs/2f63e9\\">Docs section 71</a><a class=\\"nav-link nav-link--72\\" href=\\"/docs/5ed246\\">Docs section 72</a><a class=\\"nav-link nav-link--73\\" href=\\"/docs/0c77ab\\">Docs section 73</a><a class=\\"nav-link nav-link--74\\" href=\\"/docs/ea04fd\\">Docs section 74</a><a class=\\"nav-link nav-link--75\\" href=\\"/docs/772f8b\\">Docs section 75</a><a class=\\"nav-link nav-link--76\\" href=\\"/docs/69b970\\">Docs section 76</a><a class=\\"nav-link nav-link--77\\" href=\\"/docs/9c6391\\">Docs section 77</a><a class=\\"nav-link nav-link--78\\" href=\\"/docs/630e34\\">Docs section 78</a><a class=\\"nav-link nav-link--79\\" href=\\"/docs/eb2f62\\">Docs section 79</a><a class=\\"nav-link nav-link--80\\" href=\\"/docs/0a6a43\\">Docs section 80</a><a class=\\"nav-link nav-link--81\\" href=\\"/docs/282b3a\\">Docs section 81</a><a class=\\"nav-link nav-link--82\\" href=\\"/docs/465615\\">Docs section 82</a><a class=\\"nav-link nav-link--83\\" href=\\"/docs/67d57b\\">Docs section 83</a><a class=\\"nav-link nav-link--84\\" href=\\"/docs/581b5b\\">Docs section 84</a><a class=\\"nav-link nav-link--85\\" href=\\"/docs/95f4d7\\">Docs section 85</a><a class=\\"nav-link nav-link--86\\" href=\\"/docs/1f2bc4\\">Docs section 86</a><a class=\\"nav-link nav-link--87\\" href=\\"/docs/e24276\\">Docs section 87</a><a class=\\"nav-link nav-link--88\\" href=\\"/docs/0d6a67\\">Docs section 88</a><a class=\\"nav-link nav-link--89\\" href=\\"/docs/8deac5\\">Docs section 89</a><a class=\\"nav-link nav-link--90\\" href=\\"/docs/a74729\\">Docs section 90</a><a class=\\"nav-link nav-link--91\\" href=\\"/docs/242725\\">Docs section 91</a><a class=\\"nav-link nav-link--92\\" href=\\"/docs/3902f6\\">Docs section 92</a><a class=\\"nav-link nav-link--93\\" href=\\"/docs/ea7fd1\\">Docs section 93</a><a class=\\"nav-link nav-link--94\\" href=\\"/docs/6d333b\\">Docs section 94</a><a class=\\"nav-link nav-link--95\\" href=\\"/docs/8e7a03\\">Docs section 95</a><a class=\\"nav-link nav-link--96\\" href=\\"/docs/2ac025\\">Docs section 96</a><a class=\\"nav-link nav-link--97\\" href=\\"/docs/e07386\\">Docs section 97</a><a class=\\"nav-link nav-link--98\\" href=\\"/docs/3ac521\\">Docs section 98</a><a class=\\"nav-link nav-link--99\\" href=\\"/docs/c2678c\\">Docs section 99</a><a class=\\"nav-link nav-link--100\\" href=\\"/docs/bc173e\\">Docs section 100</a><a class=\\"nav-link nav-link--101\\" href=\\"/docs/871b71\\">Docs section 101</a><a class=\\"nav-link nav-link--102\\" href=\\"/docs/206b14\\">Docs section 102</a><a class=\\"nav-link nav-link--103\\" href=\\"/docs/97ed16\\">Docs section 103</a><a class=\\"nav-link nav-link--104\\" href=\\"/docs/d9e741\\">Docs section 104</a><a class=\\"nav-link nav-link--105\\" href=\\"/docs/334ca3\\">Docs section 105</a><a class=\\"nav-link nav-link--106\\" href=\\"/docs/b660d0\\">Docs section 106</a><a class=\\"nav-link nav-link--107\\" href=\\"/docs/89f46c\\">Docs section 107</a><a class=\\"nav-link nav-link--108\\" href=\\"/docs/65b0a3\\">Docs section 108</a><a class=\\"nav-link nav-link--109\\" href=\\"/docs/82e4b1\\">Docs section 109</a><a class=\\"nav-link nav-link--110\\" href=\\"/docs/e18bbd\\">Docs section 110</a><a class=\\"nav-link nav-link--111\\" href=\\"/docs/53f236\\">Docs section 111</a><a class=\\"nav-link nav-link--112\\" href=\\"/docs/60b42a\\">Docs section 112</a><a class=\\"nav-link nav-link--113\\" href=\\"/docs/af6059\\">Docs section 113</a><a class=\\"nav-link nav-link--114\\" href=\\"/docs/7502a8\\">Docs section 114</a><a class=\\"nav-link nav-link--115\\" href=\\"/docs/25f1ac\\">Docs section 115</a><a class=\\"nav-link nav-link--116\\" href=\\"/docs/a834c6\\">Docs section 116</a><a class=\\"nav-link nav-link--117\\" href=\\"/docs/3f959d\\">Docs section 117</a><a class=\\"nav-link nav-link--118\\" href=\\"/docs/cf8ad2\\">Docs section 118</a><a class=\\"nav-link nav-link--119\\" href=\\"/docs/3fa977\\">Docs section 119</a></nav><main><h1>Refund policy</h1><p>Annual Enterprise plans: unused seats are not refunded mid-term. On request, the prorated value of seats removed within 90 days of purchase can be issued as account credit. Exceptions require approval from your Customer Success Manager. Approved refunds are processed within 5–10 business days to the original payment method.</p></main><footer><div class=\\"footer-col\\" data-i=\\"0\\"><span>© Acme Cloud</span><a href=\\"/legal/1a365\\">Legal 0</a></div><div class=\\"footer-col\\" data-i=\\"1\\"><span>© Acme Cloud</span><a href=\\"/legal/301f4\\">Legal 1</a></div><div class=\\"footer-col\\" data-i=\\"2\\"><span>© Acme Cloud</span><a href=\\"/legal/9617a\\">Legal 2</a></div><div class=\\"footer-col\\" data-i=\\"3\\"><span>© Acme Cloud</span><a href=\\"/legal/3ec8c\\">Legal 3</a></div><div class=\\"footer-col\\" data-i=\\"4\\"><span>© Acme Cloud</span><a href=\\"/legal/a92cb\\">Legal 4</a></div><div class=\\"footer-col\\" data-i=\\"5\\"><span>© Acme Cloud</span><a href=\\"/legal/f6aa4\\">Legal 5</a></div><div class=\\"footer-col\\" data-i=\\"6\\"><span>© Acme Cloud</span><a href=\\"/legal/87f49\\">Legal 6</a></div><div class=\\"footer-col\\" data-i=\\"7\\"><span>© Acme Cloud</span><a href=\\"/legal/e5030\\">Legal 7</a></div><div class=\\"footer-col\\" data-i=\\"8\\"><span>© Acme Cloud</span><a href=\\"/legal/3e5f6\\">Legal 8</a></div><div class=\\"footer-col\\" data-i=\\"9\\"><span>© Acme Cloud</span><a href=\\"/legal/510e0\\">Legal 9</a></div><div class=\\"footer-col\\" data-i=\\"10\\"><span>© Acme Cloud</span><a href=\\"/legal/4d082\\">Legal 10</a></div><div class=\\"footer-col\\" data-i=\\"11\\"><span>© Acme Cloud</span><a href=\\"/legal/246ce\\">Legal 11</a></div><div class=\\"footer-col\\" data-i=\\"12\\"><span>© Acme Cloud</span><a href=\\"/legal/0cd25\\">Legal 12</a></div><div class=\\"footer-col\\" data-i=\\"13\\"><span>© Acme Cloud</span><a href=\\"/legal/00177\\">Legal 13</a></div><div class=\\"footer-col\\" data-i=\\"14\\"><span>© Acme Cloud</span><a href=\\"/legal/0732d\\">Legal 14</a></div><div class=\\"footer-col\\" data-i=\\"15\\"><span>© Acme Cloud</span><a href=\\"/legal/e2c9e\\">Legal 15</a></div><div class=\\"footer-col\\" data-i=\\"16\\"><span>© Acme Cloud</span><a href=\\"/legal/aa7a4\\">Legal 16</a></div><div class=\\"footer-col\\" data-i=\\"17\\"><span>© Acme Cloud</span><a href=\\"/legal/a3ea8\\">Legal 17</a></div><div class=\\"footer-col\\" data-i=\\"18\\"><span>© Acme Cloud</span><a href=\\"/legal/d6008\\">Legal 18</a></div><div class=\\"footer-col\\" data-i=\\"19\\"><span>© Acme Cloud</span><a href=\\"/legal/b8751\\">Legal 19</a></div><div class=\\"footer-col\\" data-i=\\"20\\"><span>© Acme Cloud</span><a href=\\"/legal/74124\\">Legal 20</a></div><div class=\\"footer-col\\" data-i=\\"21\\"><span>© Acme Cloud</span><a href=\\"/legal/61d9e\\">Legal 21</a></div><div class=\\"footer-col\\" data-i=\\"22\\"><span>© Acme Cloud</span><a href=\\"/legal/a9855\\">Legal 22</a></div><div class=\\"footer-col\\" data-i=\\"23\\"><span>© Acme Cloud</span><a href=\\"/legal/ede1c\\">Legal 23</a></div><div class=\\"footer-col\\" data-i=\\"24\\"><span>© Acme Cloud</span><a href=\\"/legal/b7dcd\\">Legal 24</a></div><div class=\\"footer-col\\" data-i=\\"25\\"><span>© Acme Cloud</span><a href=\\"/legal/93605\\">Legal 25</a></div><div class=\\"footer-col\\" data-i=\\"26\\"><span>© Acme Cloud</span><a href=\\"/legal/0c9d5\\">Legal 26</a></div><div class=\\"footer-col\\" data-i=\\"27\\"><span>© Acme Cloud</span><a href=\\"/legal/757f4\\">Legal 27</a></div><div class=\\"footer-col\\" data-i=\\"28\\"><span>© Acme Cloud</span><a href=\\"/legal/9974b\\">Legal 28</a></div><div class=\\"footer-col\\" data-i=\\"29\\"><span>© Acme Cloud</span><a href=\\"/legal/5096d\\">Legal 29</a></div><div class=\\"footer-col\\" data-i=\\"30\\"><span>© Acme Cloud</span><a href=\\"/legal/acf56\\">Legal 30</a></div><div class=\\"footer-col\\" data-i=\\"31\\"><span>© Acme Cloud</span><a href=\\"/legal/8fc53\\">Legal 31</a></div><div class=\\"footer-col\\" data-i=\\"32\\"><span>© Acme Cloud</span><a href=\\"/legal/bdd3f\\">Legal 32</a></div><div class=\\"footer-col\\" data-i=\\"33\\"><span>© Acme Cloud</span><a href=\\"/legal/e4687\\">Legal 33</a></div><div class=\\"footer-col\\" data-i=\\"34\\"><span>© Acme Cloud</span><a href=\\"/legal/018e5\\">Legal 34</a></div><div class=\\"footer-col\\" data-i=\\"35\\"><span>© Acme Cloud</span><a href=\\"/legal/ef353\\">Legal 35</a></div><div class=\\"footer-col\\" data-i=\\"36\\"><span>© Acme Cloud</span><a href=\\"/legal/6ee63\\">Legal 36</a></div><div class=\\"footer-col\\" data-i=\\"37\\"><span>© Acme Cloud</span><a href=\\"/legal/99e95\\">Legal 37</a></div><div class=\\"footer-col\\" data-i=\\"38\\"><span>© Acme Cloud</span><a href=\\"/legal/2e056\\">Legal 38</a></div><div class=\\"footer-col\\" data-i=\\"39\\"><span>© Acme Cloud</span><a href=\\"/legal/e34f2\\">Legal 39</a></div><div class=\\"footer-col\\" data-i=\\"40\\"><span>© Acme Cloud</span><a href=\\"/legal/8e0f4\\">Legal 40</a></div><div class=\\"footer-col\\" data-i=\\"41\\"><span>© Acme Cloud</span><a href=\\"/legal/b029f\\">Legal 41</a></div><div class=\\"footer-col\\" data-i=\\"42\\"><span>© Acme Cloud</span><a href=\\"/legal/b24a8\\">Legal 42</a></div><div class=\\"footer-col\\" data-i=\\"43\\"><span>© Acme Cloud</span><a href=\\"/legal/aa0f0\\">Legal 43</a></div><div class=\\"footer-col\\" data-i=\\"44\\"><span>© Acme Cloud</span><a href=\\"/legal/d15a7\\">Legal 44</a></div><div class=\\"footer-col\\" data-i=\\"45\\"><span>© Acme Cloud</span><a href=\\"/legal/d9f16\\">Legal 45</a></div><div class=\\"footer-col\\" data-i=\\"46\\"><span>© Acme Cloud</span><a href=\\"/legal/2afce\\">Legal 46</a></div><div class=\\"footer-col\\" data-i=\\"47\\"><span>© Acme Cloud</span><a href=\\"/legal/e50ba\\">Legal 47</a></div><div class=\\"footer-col\\" data-i=\\"48\\"><span>© Acme Cloud</span><a href=\\"/legal/827fd\\">Legal 48</a></div><div class=\\"footer-col\\" data-i=\\"49\\"><span>© Acme Cloud</span><a href=\\"/legal/f979a\\">Legal 49</a></div><div class=\\"footer-col\\" data-i=\\"50\\"><span>© Acme Cloud</span><a href=\\"/legal/89724\\">Legal 50</a></div><div class=\\"footer-col\\" data-i=\\"51\\"><span>© Acme Cloud</span><a href=\\"/legal/6fdea\\">Legal 51</a></div><div class=\\"footer-col\\" data-i=\\"52\\"><span>© Acme Cloud</span><a href=\\"/legal/270af\\">Legal 52</a></div><div class=\\"footer-col\\" data-i=\\"53\\"><span>© Acme Cloud</span><a href=\\"/legal/84090\\">Legal 53</a></div><div class=\\"footer-col\\" data-i=\\"54\\"><span>© Acme Cloud</span><a href=\\"/legal/50d1d\\">Legal 54</a></div><div class=\\"footer-col\\" data-i=\\"55\\"><span>© Acme Cloud</span><a href=\\"/legal/c0630\\">Legal 55</a></div><div class=\\"footer-col\\" data-i=\\"56\\"><span>© Acme Cloud</span><a href=\\"/legal/6740b\\">Legal 56</a></div><div class=\\"footer-col\\" data-i=\\"57\\"><span>© Acme Cloud</span><a href=\\"/legal/25f62\\">Legal 57</a></div><div class=\\"footer-col\\" data-i=\\"58\\"><span>© Acme Cloud</span><a href=\\"/legal/f8f64\\">Legal 58</a></div><div class=\\"footer-col\\" data-i=\\"59\\"><span>© Acme Cloud</span><a href=\\"/legal/9666c\\">Legal 59</a></div><div class=\\"footer-col\\" data-i=\\"60\\"><span>© Acme Cloud</span><a href=\\"/legal/d5c18\\">Legal 60</a></div><div class=\\"footer-col\\" data-i=\\"61\\"><span>© Acme Cloud</span><a href=\\"/legal/5d653\\">Legal 61</a></div><div class=\\"footer-col\\" data-i=\\"62\\"><span>© Acme Cloud</span><a href=\\"/legal/0d23a\\">Legal 62</a></div><div class=\\"footer-col\\" data-i=\\"63\\"><span>© Acme Cloud</span><a href=\\"/legal/79265\\">Legal 63</a></div><div class=\\"footer-col\\" data-i=\\"64\\"><span>© Acme Cloud</span><a href=\\"/legal/833e4\\">Legal 64</a></div><div class=\\"footer-col\\" data-i=\\"65\\"><span>© Acme Cloud</span><a href=\\"/legal/b8f5a\\">Legal 65</a></div><div class=\\"footer-col\\" data-i=\\"66\\"><span>© Acme Cloud</span><a href=\\"/legal/d0c3f\\">Legal 66</a></div><div class=\\"footer-col\\" data-i=\\"67\\"><span>© Acme Cloud</span><a href=\\"/legal/8ddcb\\">Legal 67</a></div><div class=\\"footer-col\\" data-i=\\"68\\"><span>© Acme Cloud</span><a href=\\"/legal/d3c39\\">Legal 68</a></div><div class=\\"footer-col\\" data-i=\\"69\\"><span>© Acme Cloud</span><a href=\\"/legal/f3b4e\\">Legal 69</a></div><div class=\\"footer-col\\" data-i=\\"70\\"><span>© Acme Cloud</span><a href=\\"/legal/54d97\\">Legal 70</a></div><div class=\\"footer-col\\" data-i=\\"71\\"><span>© Acme Cloud</span><a href=\\"/legal/15779\\">Legal 71</a></div><div class=\\"footer-col\\" data-i=\\"72\\"><span>© Acme Cloud</span><a href=\\"/legal/4a08c\\">Legal 72</a></div><div class=\\"footer-col\\" data-i=\\"73\\"><span>© Acme Cloud</span><a href=\\"/legal/eed5a\\">Legal 73</a></div><div class=\\"footer-col\\" data-i=\\"74\\"><span>© Acme Cloud</span><a href=\\"/legal/43826\\">Legal 74</a></div><div class=\\"footer-col\\" data-i=\\"75\\"><span>© Acme Cloud</span><a href=\\"/legal/9d49d\\">Legal 75</a></div><div class=\\"footer-col\\" data-i=\\"76\\"><span>© Acme Cloud</span><a href=\\"/legal/a9902\\">Legal 76</a></div><div class=\\"footer-col\\" data-i=\\"77\\"><span>© Acme Cloud</span><a href=\\"/legal/6accb\\">Legal 77</a></div><div class=\\"footer-col\\" data-i=\\"78\\"><span>© Acme Cloud</span><a href=\\"/legal/50f2c\\">Legal 78</a></div><div class=\\"footer-col\\" data-i=\\"79\\"><span>© Acme Cloud</span><a href=\\"/legal/3bdef\\">Legal 79</a></div><div class=\\"footer-col\\" data-i=\\"80\\"><span>© Acme Cloud</span><a href=\\"/legal/c97f1\\">Legal 80</a></div><div class=\\"footer-col\\" data-i=\\"81\\"><span>© Acme Cloud</span><a href=\\"/legal/3abd2\\">Legal 81</a></div><div class=\\"footer-col\\" data-i=\\"82\\"><span>© Acme Cloud</span><a href=\\"/legal/742fa\\">Legal 82</a></div><div class=\\"footer-col\\" data-i=\\"83\\"><span>© Acme Cloud</span><a href=\\"/legal/c2b0e\\">Legal 83</a></div><div class=\\"footer-col\\" data-i=\\"84\\"><span>© Acme Cloud</span><a href=\\"/legal/c9364\\">Legal 84</a></div><div class=\\"footer-col\\" data-i=\\"85\\"><span>© Acme Cloud</span><a href=\\"/legal/eed8a\\">Legal 85</a></div><div class=\\"footer-col\\" data-i=\\"86\\"><span>© Acme Cloud</span><a href=\\"/legal/eb7a2\\">Legal 86</a></div><div class=\\"footer-col\\" data-i=\\"87\\"><span>© Acme Cloud</span><a href=\\"/legal/89637\\">Legal 87</a></div><div class=\\"footer-col\\" data-i=\\"88\\"><span>© Acme Cloud</span><a href=\\"/legal/14013\\">Legal 88</a></div><div class=\\"footer-col\\" data-i=\\"89\\"><span>© Acme Cloud</span><a href=\\"/legal/b981a\\">Legal 89</a></div></footer></body></html>"
  },
  {
    "role": "assistant",
    "content": "Thanks for your patience. Here's what the policy says for account ACME-88213 (Enterprise annual, term Apr 1 2026 – Mar 31 2027):\\n\\n- **Mid-term seat reductions aren't refunded.** Seat reductions take effect at renewal [doc:4410].\\n- **Exception:** seats removed within 90 days of purchase can be credited at their prorated value. Your October seats qualify if they were added on or after ~Aug 2026 [Refund policy].\\n- **Cash refunds** need approval from your CSM (J. Okafor). Once approved they take **5–10 business days** to reach the original payment method.\\n\\nWant me to open a request with your CSM for the 69 unused seats?",
    "usage": {
      "prompt_tokens": 9099,
      "completion_tokens": 162,
      "total_tokens": 9261
    }
  },
  {
    "role": "user",
    "content": "Yes please, go ahead."
  },
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [
      {
        "id": "call_PSRTN1ghZpUowBqChYNqNDoS",
        "type": "function",
        "function": {
          "name": "create_ticket",
          "arguments": "{\\"account_id\\":\\"ACME-88213\\",\\"queue\\":\\"csm\\",\\"subject\\":\\"Prorated credit/refund request: 69 unused Enterprise seats\\",\\"priority\\":\\"normal\\"}"
        }
      }
    ],
    "usage": {
      "prompt_tokens": 9261,
      "completion_tokens": 70,
      "total_tokens": 9331
    }
  },
  {
    "role": "tool",
    "tool_call_id": "call_PSRTN1ghZpUowBqChYNqNDoS",
    "name": "create_ticket",
    "content": "{\\"ticket_id\\":\\"CS-20931\\",\\"status\\":\\"open\\",\\"assignee\\":\\"J. Okafor\\",\\"sla_hours\\":24}"
  },
  {
    "role": "assistant",
    "content": "Done: ticket **CS-20931** is open with J. Okafor, who should reply within 24 hours. Anything else I can help with?",
    "usage": {
      "prompt_tokens": 9346,
      "completion_tokens": 32,
      "total_tokens": 9378
    }
  }
]
`;export{a as default};
