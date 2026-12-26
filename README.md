Dutch Clock Auction, plus HyperLerp

Hosted at:
https://dreeves.github.io/clauction/


## Possible Next Tasks

- [GRA] If vfin=0, gray out disallowed parts of the concavity slider rather than give an error.
- [BAE] Backend like tauction aka sealreveal.
- [NOM] Naming the auction like in tauction; probably a blurb too.
- [WON] Move the current time somewhere more subtle and have the "won at" field blank until someone actually wins.
- [SLI] Sliders should let you click anywhere on the slider to jump there, though not sure how much this matters.
- [STA] The starts-in number should go negative and tell you how long ago it started. Death to if-statements.


Notes from Beeminder Discord on 2021-12-30:

Makeshift Dutch clock auction for the last donut:
<img 
alt="picture of donut box with a series of prices, crossing out the previous one and replacing with a lower price"
src="https://cdn.glitch.me/527a8e83-6752-4cae-9659-71c0b5087f3e/tmp-donut.png?v=1640870137736"/>

Feature request: Put the start and end price and start and end time as URL parameters.

---

Ooh ooh, can we make this so that you can also just enter raw real numbers / unixtimes if you want to, ignoring the fact that those can be interpreted as times, as a way for this to subsume hyperlerp: https://codepen.io/dreev/pen/OPVddQW/

That question is not going to make sense yet, I'm guessing. Also possible it's not going to be possible to do what I have in mind without violating anti-magic, but maybe!


I think with a nice implementation of this, use cases will materialize. Like it will be easy and fun to throw up a clauction for the last piece of pie or whatever, starting at $100 and decaying quickly to something more reasonable like $10 and then gradually hitting $0 by whenever it might go bad by. If it's prominently counting down and easy to buzz in...


## Cognata

* http://bid.yootl.es
* http://messymatters.com/yootles
* http://dreev.es/auction
* http://dreev.es/tatonnement
* http://dreev.es/nootle
* http://yootl.es
* http://expectorant.yootl.es
* http://biddybuddy.dreev.repl.co
* https://www.youtube.com/watch?v=JP7o4uyJalM (manifest 2024 talk)
