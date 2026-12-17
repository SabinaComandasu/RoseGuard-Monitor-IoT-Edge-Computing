// Speaker script, one entry per slide, in deck order. who = speaker, sec = target time.
const S = (title, sec, text) => ({ who: "Sabina", title, sec, text });
const A = (title, sec, text) => ({ who: "Andra", title, sec, text });

module.exports = [
  A("Title", 25,
`Our project is RoseGuard. You put your finger on a small sensor. It measures your pulse and how much oxygen is in your blood. If something is wrong, the device itself beeps. It also sends the numbers to a computer over Bluetooth. Sabina is holding the real device.`),

  A("The brief", 35,
`We had to deliver three things. One: a device that works. Two: the rules that decide when to raise an alarm. Three: proof that it is fast and accurate. We chose simple rules, like "if oxygen is too low for ten seconds, beep". Simple rules are easy to explain and easy to test. We also spent a lot of time on throwing away bad readings, because a moving finger gives bad numbers.`),

  A("Results at a glance", 33,
`Here is the short version. Every fake emergency we tested was caught, and there were no false alarms. Compared to a real pulse oximeter from the pharmacy, our pulse is off by about 2 beats per minute, and our oxygen by less than 1 percent. The device is very fast: one reading takes 3 millionths of a second. Sabina will now show you the device.`),

  S("Section: Prototype", 5,
`First, the device.`),

  S("The edge node", 40,
`The brain is a small board called ESP32. The sensor under the finger shines red light into the skin and measures how much comes back. From that we get the pulse and the oxygen. A second sensor measures skin temperature. The small screen shows the numbers, and the speaker beeps when there is a problem. The board takes about 26 readings every second, and it still has lots of free memory.`),

  S("From fingertip to dashboard", 40,
`This is how the data travels. The finger goes on the sensor. The board does all the thinking: it cleans the signal, finds the heartbeats and decides if there is an alarm. Then it sends the results over Bluetooth to the laptop. The laptop only passes them on. Node-RED, on the right, saves everything and shows it on a screen. The board sends the numbers once per second, and an alarm right away.`),

  S("On-device signal pipeline", 40,
`Here is what the board does with each reading, step by step. It reads the sensor. It removes the noise. It finds each heartbeat. Then it checks every beat: if a beat is much too early or too late compared to the last few, it is thrown away. From the good beats it calculates the pulse and the oxygen. At the end it gives the signal a score from 0 to 100. Moving, pressing too hard or a weak signal all lower the score.`),

  S("Node-RED gateway", 30,
`This is Node-RED. It is a tool where you connect boxes instead of writing code. Every message from the device comes in on the left. Then it is sorted: normal readings go to the charts, alarms go to a pop-up, and everything is saved to a file. If the device goes quiet for ten seconds, Node-RED raises its own alarm.`),

  S("The dashboard", 35,
`This is our web page, connected live to the device. At the top: oxygen, pulse and temperature, the same numbers as on the small screen. Below: how good the signal is, how well Bluetooth is working, and how hard the board is working. At the bottom is the list of alarms, which we can download.`),

  S("Checked against a reference oximeter", 30,
`To check our numbers, I wore a real pulse oximeter on my other hand and compared the two every 30 seconds. Here our device says 87 and the real one says 86. Almost the same. The oxygen was still wrong in this photo; we fixed that later. One tip: put the soft pad of your finger on the sensor, not the tip.`),

  S("Section: Alert logic", 5,
`Now, the alarms.`),

  S("Three rules", 40,
`We have three alarms: oxygen too low, pulse too high, and pulse too low. Each has a yellow level and a red level. A bad number must stay bad for a while before we beep: ten seconds for oxygen, fifteen for the pulse. One bad second is not enough. And if the signal is bad, for example the finger is moving, we do not raise any alarm at all.`),

  S("State machine", 35,
`Think of it like a traffic light. Normal is green. When a number goes bad, we wait. If it stays bad long enough, the alarm turns on. To turn it off, the number must come back clearly into the safe zone, not just barely. Otherwise the alarm would flicker on and off all the time. And if the signal is bad, everything freezes until it is good again.`),

  S("Alerts in action", 38,
`These pictures are from a video of the device testing itself with fake data. First, everything is normal. Then the oxygen drops, and the screen says "low oxygen". Then the pulse goes up, and it says "high pulse". In the last picture the finger moves: the device notices, and it does not raise a new alarm.`),

  S("Section: Tests and samples", 7,
`Now our tests, with all the real numbers.`),

  S("Six tests", 30,
`We did six tests over two days. One with fake data, to check the alarms. One for Bluetooth. Two sitting still, next to a real pulse oximeter: one before our fixes and one after. One after exercise, to get a really high pulse. And one where I moved my hand on purpose.`),

  S("T1 simulation samples", 30,
`This is the test with fake data. On the left you see the pulse and the oxygen going up and down on purpose. On the right is every alarm the device sent. Every time the numbers went bad, an alarm turned on. Every time they came back, it turned off. Oxygen alarms came after about 10 seconds, pulse alarms after about 15, exactly as we set them.`),

  S("T1 results", 30,
`So: four fake emergencies, four alarms. No false alarms. Nothing lost on the way. The bar chart shows why the alarm comes a bit late. The dark part is the waiting time we chose on purpose. The light part is the time the numbers need to get there. In total, about 16 seconds for oxygen and 24 for the pulse.`),

  S("Chain test", 30,
`Here we tested Bluetooth. Every five seconds, the laptop sent a small message to the device and timed the answer. We did this 68 times. On average the answer came back in under a tenth of a second. Not one message got lost, and every alarm reached Node-RED.`),

  S("T2 at rest, before the fixes", 35,
`This is the first test sitting still: 21 pairs of numbers. Pink is our device, grey is the real oximeter. Our pulse was close, but usually a little too low. The two tall spikes came from a bad signal. And the red column shows a real problem: our oxygen always said 100 percent, while the real one said around 96. So we had two things to fix.`),

  S("T2b after the fixes", 30,
`After the fixes, we did the test again the next day. Now the two lines almost sit on top of each other. Our oxygen says 97, the real one says 96 to 98. Only two numbers, the orange ones, are a bit further off.`),

  S("T4 exercise", 30,
`For a really high pulse, I exercised for three minutes and then sat down. Our device said 152, the real one said 148. After 15 seconds, the alarm turned on, just as planned. As my pulse slowly came down, the alarm stayed on without flickering, and it turned off when I calmed down.`),

  S("T4 samples", 20,
`Here are all the numbers from that test. Even with a high pulse, we are off by less than 3 beats per minute. The one red number is the very first reading, before the device had settled.`),

  S("T3 motion timeline", 25,
`In this test I sat still, then moved my hand, again and again, for seven minutes. The grey areas are where the device said "you are moving". It caught every single time. In the bottom chart you see one strange spike, to 194. I will explain it on the next slide.`),

  S("T3 summary", 33,
`While I moved, the signal score dropped a lot, so the device switched the alarms off. No false alarms. The spike happened when my finger came back on the sensor: the very first beat was wrong. The device waits 15 seconds before an alarm, so it did not beep, but it was close. The fix is easy: wait a few beats after the finger comes back. Andra will now talk about speed.`),

  A("Section: Real-time performance", 7,
`Last part: how fast it is.`),

  A("Edge timing", 35,
`A new reading arrives every 39 thousandths of a second. The board needs only 3 millionths of a second to handle it. So it is resting almost all the time. There is one slow moment: when the speaker beeps, the board is busy for about half a second. The sensor can store 32 readings while it waits. It never needed more than 15, so nothing was lost.`),

  A("Accuracy, two fixes", 35,
`Remember the two problems? First, the pulse was a bit too low. The sensor's clock was a little faster than the manual says, so we now measure the real speed. Second, the oxygen always said 100. We corrected the formula using the real oximeter. After the fixes, the pulse error dropped from almost 5 to about 2 beats per minute, and the oxygen error from almost 4 to less than 1 percent.`),

  A("Artifact removal", 25,
`Sitting still, the device throws away about one beat in five, because the signal from a finger is weak. That sounds like a lot, but those beats would make the pulse wrong. When we moved on purpose, almost half the time was marked as bad. And in all the tests together: zero false alarms.`),

  A("Discussion", 35,
`What did we learn? One: the board is very powerful for this job, so there is room for smarter features later. Two: how you hold your finger matters more than any clever math. Three: waiting a few seconds before an alarm costs a little time, but it stops all the false alarms. And to be honest: we tested on one person, with a pharmacy oximeter. This is not a medical device.`),

  A("Conclusion", 30,
`To sum up: we built the device, the alarms work, and we measured everything with real numbers. Next we would add a short wait after the finger is placed, a beep that does not block the board, a battery, and better oxygen accuracy. Thank you. Any questions?`),
];
